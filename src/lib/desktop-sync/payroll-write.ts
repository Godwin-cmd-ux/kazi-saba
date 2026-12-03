import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import type { SessionUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/rbac";
import { hasDepartmentAccess } from "@/lib/hr/access";
import { roundMoney } from "@/lib/finance/format";
import { ensureFinanceClearance, requireSourceClearance } from "@/lib/finance/clearance";
import { monthEnd, postLedgerEntry, salaryAdvanceBalance, withSerializable } from "@/lib/finance/ledger";
import {
  buildPayrollItems,
  computePayrollItem,
  NoPayrollEmployeesError,
  payrollItemId,
} from "@/lib/finance/payroll";
import { serializeRow } from "./models";
import { deterministicWriteFailure } from "./write-errors";
import type { DesktopOperation, DesktopOperationResult } from "./protocol";
import { readableSelectFor, resourceDefinition } from "./resources";

class PayrollWorkflowError extends Error {}

function rejected(
  operation: DesktopOperation,
  code: string,
  error: string,
): DesktopOperationResult {
  return { id: operation.id, status: "rejected", error, code };
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

async function readable(
  user: SessionUser,
  resource: "PayrollRun" | "PayrollItem",
  id: string,
): Promise<Record<string, unknown> | null> {
  const definition = resourceDefinition(resource);
  if (!definition) return null;
  const row =
    resource === "PayrollRun"
      ? await prisma.payrollRun.findUnique({ where: { id }, select: readableSelectFor(user, definition) })
      : await prisma.payrollItem.findUnique({ where: { id }, select: readableSelectFor(user, definition) });
  return row ? serializeRow(resource, row as Record<string, unknown>) : null;
}

/**
 * The website's recovery-capacity check: what a run withholds from an employee's
 * advance can never exceed the advance less what other open runs already
 * withheld.
 */
async function assertRecoveryCapacity(tx: Parameters<Parameters<typeof withSerializable>[0]>[0], runId: string) {
  const recoveries = await tx.salaryAdvanceRecovery.groupBy({
    by: ["advanceId"],
    where: { payrollItem: { runId } },
    _sum: { amount: true },
  });
  for (const recovery of recoveries.sort((a, b) => a.advanceId.localeCompare(b.advanceId))) {
    const advance = await tx.salaryAdvance.findUnique({
      where: { id: recovery.advanceId },
      select: { amount: true },
    });
    if (!advance) throw new PayrollWorkflowError("The advance behind a recovery could not be found.");
    const reserved = await tx.salaryAdvanceRecovery.groupBy({
      by: ["advanceId"],
      where: {
        advanceId: recovery.advanceId,
        payrollItem: {
          run: { id: { not: runId }, status: { in: ["SUBMITTED", "APPROVED", "POSTED"] } },
        },
      },
      _sum: { amount: true },
    });
    const reservedAmount = reserved.reduce((sum, row) => sum + Number(row._sum.amount ?? 0), 0);
    if (Number(recovery._sum.amount ?? 0) > Number(advance.amount) - reservedAmount + 0.005) {
      throw new PayrollWorkflowError("An advance recovery is more than the advance still owed.");
    }
  }
}

/**
 * Payroll runs are generated, recalculated, submitted and posted. Generation and
 * recalculation are server-derived: the desktop supplies the period and the ids,
 * the server rebuilds every line from its own salaries, tax bands, NSSF settings
 * and advance recoveries. Submitting raises the Finance claim; posting needs that
 * claim cleared and books the ledger.
 */
export async function applyPayrollRunOperation(
  user: SessionUser,
  operation: DesktopOperation,
): Promise<DesktopOperationResult> {
  const definition = resourceDefinition("PayrollRun");
  if (!definition?.write) {
    return rejected(operation, "READ_ONLY_RESOURCE", "Payroll writes are unavailable.");
  }
  if (!hasDepartmentAccess(user, "finance")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to run payroll.");
  }
  if (operation.type === "DELETE") {
    return rejected(operation, "DELETE_NOT_SUPPORTED", "Payroll runs are not deleted from the desktop.");
  }

  try {
    if (operation.type === "CREATE") {
      if (!hasPermission(user, "finance.payroll.create")) {
        return rejected(operation, "FORBIDDEN", "You are not allowed to run payroll.");
      }
      const existing = await prisma.payrollRun.findUnique({ where: { id: operation.recordId } });
      if (existing) {
        return { id: operation.id, status: "duplicate", record: await readable(user, "PayrollRun", existing.id) };
      }

      const payload = (operation.payload ?? {}) as Record<string, unknown>;
      const year = toNumber(payload.year);
      const month = toNumber(payload.month);
      if (year === null || !Number.isInteger(year) || year < 2000 || year > 2100) {
        return rejected(operation, "VALIDATION", "Select a valid payroll year.");
      }
      if (month === null || !Number.isInteger(month) || month < 1 || month > 12) {
        return rejected(operation, "VALIDATION", "Select a valid payroll month.");
      }
      const period = await prisma.payrollRun.findUnique({
        where: { year_month: { year, month } },
      });
      if (period) {
        return rejected(operation, "PAYROLL_EXISTS", "A payroll run already exists for this period.");
      }

      let runId = "";
      try {
        runId = await withSerializable(async (tx) => {
          const run = await tx.payrollRun.create({
            data: {
              id: operation.recordId,
              year,
              month,
              notes: text(payload.notes).slice(0, 500) || null,
              createdById: user.id,
            },
          });
          await buildPayrollItems(tx, run.id, year, month, {
            idFor: (employeeId) => payrollItemId(run.id, employeeId),
          });
          return run.id;
        });
      } catch (error) {
        if (error instanceof NoPayrollEmployeesError) {
          return rejected(operation, "NO_EMPLOYEES", "There are no active employees with a basic salary.");
        }
        throw error;
      }

      await recordAudit({
        actorId: user.id,
        actorEmail: user.email,
        action: "finance.payroll.generate",
        module: "finance",
        entityType: "PayrollRun",
        entityId: runId,
        description: `Generated payroll run for ${month}/${year} from desktop synchronization`,
        newValue: { year, month },
      });
      return { id: operation.id, status: "applied", record: await readable(user, "PayrollRun", runId) };
    }

    // UPDATE: submit for clearance, or post an approved, cleared run.
    const payload = (operation.payload ?? {}) as Record<string, unknown>;
    const target = text(payload.status).toUpperCase();
    const run = await prisma.payrollRun.findUnique({
      where: { id: operation.recordId },
      include: { items: { select: { netSalary: true } } },
    });
    if (!run) {
      return { id: operation.id, status: "conflict", record: null, code: "MISSING_RECORD" };
    }
    if (operation.baseVersion && run.updatedAt.toISOString() !== operation.baseVersion) {
      return {
        id: operation.id,
        status: "conflict",
        record: await readable(user, "PayrollRun", run.id),
        code: "VERSION_MISMATCH",
        error: "The cloud payroll run changed after this desktop opened it",
      };
    }
    const netTotal = roundMoney(run.items.reduce((sum, item) => sum + Number(item.netSalary), 0));

    if (target === "SUBMITTED") {
      if (!hasPermission(user, "finance.payroll.create")) {
        return rejected(operation, "FORBIDDEN", "You are not allowed to submit payroll runs.");
      }
      if (run.status !== "DRAFT") {
        return rejected(operation, "NOT_DRAFT", "Only a draft payroll run can be submitted.");
      }
      try {
        await withSerializable(async (tx) => {
          const current = await tx.payrollRun.findUnique({
            where: { id: run.id },
            include: { items: { select: { netSalary: true } } },
          });
          if (!current || current.status !== "DRAFT") {
            throw new PayrollWorkflowError("Only a draft payroll run can be submitted.");
          }
          await assertRecoveryCapacity(tx, current.id);
          const total = roundMoney(current.items.reduce((sum, item) => sum + Number(item.netSalary), 0));
          const updated = await tx.payrollRun.updateMany({
            where: { id: current.id, status: "DRAFT" },
            data: { status: "SUBMITTED", submittedAt: new Date() },
          });
          if (updated.count === 0) throw new PayrollWorkflowError("Only a draft payroll run can be submitted.");
          await ensureFinanceClearance(tx, {
            id: `fc-${current.id}`,
            sourceType: "payroll_run",
            sourceId: current.id,
            departmentCode: "FIN",
            description: `Payroll ${current.year}-${String(current.month).padStart(2, "0")}`,
            amount: total,
            requestedById: user.id,
          });
        });
      } catch (error) {
        if (error instanceof PayrollWorkflowError) {
          return rejected(operation, "SUBMIT_REFUSED", error.message);
        }
        throw error;
      }

      await recordAudit({
        actorId: user.id,
        actorEmail: user.email,
        action: "finance.payroll.submit",
        module: "finance",
        entityType: "PayrollRun",
        entityId: run.id,
        description: "Submitted payroll run for approval from desktop synchronization",
        newValue: { netTotal },
      });
      return { id: operation.id, status: "applied", record: await readable(user, "PayrollRun", run.id) };
    }

    if (target === "POSTED") {
      if (!hasPermission(user, "finance.payroll.post")) {
        return rejected(operation, "FORBIDDEN", "You are not allowed to post payroll runs.");
      }
      if (run.status !== "APPROVED") {
        return rejected(operation, "NOT_APPROVED", "Only an approved payroll run can be posted.");
      }
      try {
        await withSerializable(async (tx) => {
          const current = await tx.payrollRun.findUnique({
            where: { id: run.id },
            include: { items: { select: { netSalary: true } } },
          });
          if (!current || current.status !== "APPROVED") {
            throw new PayrollWorkflowError("Only an approved payroll run can be posted.");
          }
          if (!(await requireSourceClearance(tx, "payroll_run", current.id))) {
            throw new PayrollWorkflowError("This payroll run has not been cleared by Finance.");
          }
          await assertRecoveryCapacity(tx, current.id);
          const updated = await tx.payrollRun.updateMany({
            where: { id: current.id, status: "APPROVED" },
            data: { status: "POSTED", postedById: user.id, postedAt: new Date() },
          });
          if (updated.count === 0) throw new PayrollWorkflowError("Only an approved payroll run can be posted.");

          const total = roundMoney(current.items.reduce((sum, item) => sum + Number(item.netSalary), 0));
          await postLedgerEntry(tx, {
            entryDate: monthEnd(current.year, current.month),
            direction: "OUTFLOW",
            category: "PAYROLL",
            amount: total,
            description: `Payroll ${current.month}/${current.year} net pay`,
            sourceType: "payroll_run",
            sourceId: current.id,
            createdById: user.id,
          });

          const recovered = await tx.salaryAdvanceRecovery.groupBy({
            by: ["advanceId"],
            where: { payrollItem: { runId: current.id } },
            _sum: { amount: true },
          });
          for (const row of recovered) {
            const balance = await salaryAdvanceBalance(tx, row.advanceId);
            if (balance <= 0.005) {
              await tx.salaryAdvance.update({
                where: { id: row.advanceId },
                data: { status: "CLOSED" },
              });
            }
          }
        });
      } catch (error) {
        if (error instanceof PayrollWorkflowError) {
          return rejected(operation, "POST_REFUSED", error.message);
        }
        throw error;
      }

      await recordAudit({
        actorId: user.id,
        actorEmail: user.email,
        action: "finance.payroll.post",
        module: "finance",
        entityType: "PayrollRun",
        entityId: run.id,
        description: "Posted payroll run and advance recoveries from desktop synchronization",
        newValue: { netTotal },
      });
      return { id: operation.id, status: "applied", record: await readable(user, "PayrollRun", run.id) };
    }

    return rejected(operation, "UNSUPPORTED_UPDATE", "Only submitting or posting a payroll run is supported.");
  } catch (error) {
    const deterministic = deterministicWriteFailure(error);
    if (deterministic) {
      return { id: operation.id, status: "rejected", ...deterministic };
    }
    console.error("[desktop-sync] payroll run operation failed", error);
    return {
      id: operation.id,
      status: "retry",
      error: "The server could not apply this payroll change yet",
    };
  }
}

/**
 * Payroll lines keep their server-derived figures: a line is re-computed from the
 * employee's salary, the tax bands, the NSSF settings and the advance still owed,
 * so a desktop draft can never carry numbers the server would not produce.
 */
export async function applyPayrollItemOperation(
  user: SessionUser,
  operation: DesktopOperation,
): Promise<DesktopOperationResult> {
  const definition = resourceDefinition("PayrollItem");
  if (!definition?.write) {
    return rejected(operation, "READ_ONLY_RESOURCE", "Payroll line writes are unavailable.");
  }
  if (!hasDepartmentAccess(user, "finance")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to change payroll lines.");
  }
  if (!hasPermission(user, "finance.payroll.create")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to change payroll lines.");
  }

  try {
    const payload = (operation.payload ?? {}) as Record<string, unknown>;
    const item = await prisma.payrollItem.findUnique({
      where: { id: operation.recordId },
      include: { run: { select: { id: true, status: true, year: true, month: true } } },
    });

    if (operation.type === "CREATE") {
      if (item) {
        return { id: operation.id, status: "duplicate", record: await readable(user, "PayrollItem", item.id) };
      }
      const runId = text(payload.runId);
      const employeeId = text(payload.employeeId);
      const run = await prisma.payrollRun.findUnique({ where: { id: runId } });
      if (!run || !employeeId) {
        return rejected(operation, "VALIDATION", "The payroll run or employee could not be found.");
      }
      if (run.status !== "DRAFT") {
        return rejected(operation, "NOT_DRAFT", "Payroll lines can only change while the run is a draft.");
      }
      const computed = await withSerializable(async (tx) => {
        const figures = await computePayrollItem(tx, employeeId, run.year, run.month);
        if (!figures) return null;
        await tx.payrollItem.create({
          data: {
            id: operation.recordId,
            runId: run.id,
            employeeId,
            basicSalary: String(figures.basicSalary),
            grossSalary: String(figures.grossSalary),
            paye: String(figures.paye),
            nssfEmployee: String(figures.nssfEmployee),
            nssfEmployer: String(figures.nssfEmployer),
            advanceRecovery: String(figures.advanceRecovery),
            netSalary: String(figures.netSalary),
            employerCost: String(figures.employerCost),
            recoveries:
              figures.advanceId && figures.advanceRecovery > 0
                ? { create: [{ advanceId: figures.advanceId, amount: String(figures.advanceRecovery) }] }
                : undefined,
          },
        });
        return true;
      });
      if (!computed) {
        return rejected(operation, "VALIDATION", "That employee is not on this payroll.");
      }
      return { id: operation.id, status: "applied", record: await readable(user, "PayrollItem", operation.recordId) };
    }

    if (!item) {
      return { id: operation.id, status: "conflict", record: null, code: "MISSING_RECORD" };
    }
    if (item.run.status !== "DRAFT") {
      return rejected(operation, "NOT_DRAFT", "Payroll lines can only change while the run is a draft.");
    }

    if (operation.type === "DELETE") {
      await prisma.payrollItem.delete({ where: { id: item.id } });
      return { id: operation.id, status: "applied", record: null };
    }

    const recomputed = await withSerializable(async (tx) => {
      const figures = await computePayrollItem(tx, item.employeeId, item.run.year, item.run.month);
      if (!figures) return false;
      await tx.payrollItem.update({
        where: { id: item.id },
        data: {
          basicSalary: String(figures.basicSalary),
          grossSalary: String(figures.grossSalary),
          paye: String(figures.paye),
          nssfEmployee: String(figures.nssfEmployee),
          nssfEmployer: String(figures.nssfEmployer),
          advanceRecovery: String(figures.advanceRecovery),
          netSalary: String(figures.netSalary),
          employerCost: String(figures.employerCost),
        },
      });
      await tx.salaryAdvanceRecovery.deleteMany({ where: { payrollItemId: item.id } });
      if (figures.advanceId && figures.advanceRecovery > 0) {
        await tx.salaryAdvanceRecovery.create({
          data: {
            advanceId: figures.advanceId,
            payrollItemId: item.id,
            amount: String(figures.advanceRecovery),
          },
        });
      }
      return true;
    });
    if (!recomputed) {
      return rejected(operation, "VALIDATION", "That employee is not on this payroll.");
    }
    return { id: operation.id, status: "applied", record: await readable(user, "PayrollItem", item.id) };
  } catch (error) {
    const deterministic = deterministicWriteFailure(error);
    if (deterministic) {
      return { id: operation.id, status: "rejected", ...deterministic };
    }
    console.error("[desktop-sync] payroll line operation failed", error);
    return {
      id: operation.id,
      status: "retry",
      error: "The server could not apply this payroll line change yet",
    };
  }
}
