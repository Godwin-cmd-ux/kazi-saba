import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import type { SessionUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/rbac";
import { hasDepartmentAccess } from "@/lib/hr/access";
import { roundMoney } from "@/lib/finance/format";
import { calculationOutstanding } from "@/lib/finance/tax";
import { withSerializable } from "@/lib/finance/ledger";
import { serializeRow } from "./models";
import type { DesktopOperation, DesktopOperationResult } from "./protocol";
import { readableSelectFor, resourceDefinition } from "./resources";

class TaxWorkflowError extends Error {}

const MAX_AMOUNT = 100_000_000_000_000;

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

function toDate(value: unknown): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function dateOnly(value: Date): Date {
  return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
}

async function readable(
  user: SessionUser,
  id: string,
): Promise<Record<string, unknown> | null> {
  const definition = resourceDefinition("CompanyTaxCalculation");
  if (!definition) return null;
  const row = await prisma.companyTaxCalculation.findUnique({
    where: { id },
    select: readableSelectFor(user, definition),
  });
  return row ? serializeRow("CompanyTaxCalculation", row) : null;
}

/**
 * Company tax is calculated on the server from the rule snapshot, so the desktop
 * only records the two external facts: what TRA assessed and what was paid. Both
 * keep the website's state and overpayment rules; creating a calculation stays an
 * online action because its estimate needs the tax engine and the rule in force.
 */
export async function applyCompanyTaxOperation(
  user: SessionUser,
  operation: DesktopOperation,
): Promise<DesktopOperationResult> {
  const definition = resourceDefinition("CompanyTaxCalculation");
  if (!definition?.write) {
    return rejected(operation, "READ_ONLY_RESOURCE", "Company tax writes are unavailable.");
  }
  if (!hasDepartmentAccess(user, "finance")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to record tax assessments or payments.");
  }
  if (operation.type !== "UPDATE") {
    return rejected(
      operation,
      "UNSUPPORTED_OPERATION",
      operation.type === "CREATE"
        ? "A tax calculation is estimated on the server; record it while connected."
        : "Tax calculations are not deleted from the desktop.",
    );
  }
  if (!hasPermission(user, "finance.tax.assess")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to record tax assessments or payments.");
  }

  try {
    const payload = (operation.payload ?? {}) as Record<string, unknown>;
    const calculation = await prisma.companyTaxCalculation.findUnique({
      where: { id: operation.recordId },
    });
    if (!calculation) {
      return { id: operation.id, status: "conflict", record: null, code: "MISSING_RECORD" };
    }
    if (operation.baseVersion && calculation.updatedAt.toISOString() !== operation.baseVersion) {
      return {
        id: operation.id,
        status: "conflict",
        record: await readable(user, calculation.id),
        code: "VERSION_MISMATCH",
        error: "The cloud tax calculation changed after this desktop opened it",
      };
    }

    const paidAt = toDate(payload.paidAt);
    const isPayment = paidAt !== null;
    const amount = toNumber(isPayment ? payload.paidAmount : payload.assessedAmount);
    if (amount === null || amount < 0 || amount > MAX_AMOUNT) {
      return rejected(operation, "VALIDATION", "Enter a valid amount.");
    }

    if (isPayment) {
      const payment = roundMoney(amount);
      if (payment <= 0) return rejected(operation, "VALIDATION", "Enter a valid payment amount.");
      try {
        await withSerializable(async (tx) => {
          const current = await tx.companyTaxCalculation.findUnique({ where: { id: calculation.id } });
          if (!current) throw new TaxWorkflowError("The tax calculation could not be found.");
          if (current.status === "PAID") throw new TaxWorkflowError("This calculation is already paid.");
          if (current.status !== "ASSESSED" || current.assessedAmount === null) {
            throw new TaxWorkflowError("Record the TRA assessment before recording a payment.");
          }
          const outstanding = calculationOutstanding(Number(current.assessedAmount), Number(current.paidAmount));
          if (payment > outstanding + 0.005) {
            throw new TaxWorkflowError("The payment is more than the outstanding tax.");
          }
          const paidAmount = roundMoney(Number(current.paidAmount) + payment);
          const status = paidAmount >= Number(current.assessedAmount) ? "PAID" : "ASSESSED";
          const updated = await tx.companyTaxCalculation.updateMany({
            where: {
              id: current.id,
              status: "ASSESSED",
              assessedAmount: current.assessedAmount,
              paidAmount: current.paidAmount,
            },
            data: { paidAmount: String(paidAmount), paidAt: dateOnly(paidAt), status, updatedById: user.id },
          });
          if (updated.count !== 1) throw new TaxWorkflowError("The tax payment could not be recorded.");
        });
      } catch (error) {
        if (error instanceof TaxWorkflowError) {
          return rejected(operation, "PAYMENT_REFUSED", error.message);
        }
        throw error;
      }
      await recordAudit({
        actorId: user.id,
        actorEmail: user.email,
        action: "finance.tax.payment.record",
        module: "finance",
        entityType: "CompanyTaxCalculation",
        entityId: calculation.id,
        description: "Recorded evidence of external tax payment from desktop synchronization",
        newValue: { paymentAmount: String(payment), paymentDate: text(payload.paidAt).slice(0, 10) },
      });
      return { id: operation.id, status: "applied", record: await readable(user, calculation.id) };
    }

    const assessed = roundMoney(amount);
    try {
      await withSerializable(async (tx) => {
        const current = await tx.companyTaxCalculation.findUnique({ where: { id: calculation.id } });
        if (!current) throw new TaxWorkflowError("The tax calculation could not be found.");
        if (current.status !== "ESTIMATED") {
          throw new TaxWorkflowError("Only an estimated calculation can be assessed.");
        }
        const updated = await tx.companyTaxCalculation.updateMany({
          where: { id: current.id, status: "ESTIMATED" },
          data: { assessedAmount: String(assessed), status: "ASSESSED", updatedById: user.id },
        });
        if (updated.count !== 1) throw new TaxWorkflowError("Only an estimated calculation can be assessed.");
      });
    } catch (error) {
      if (error instanceof TaxWorkflowError) {
        return rejected(operation, "ASSESSMENT_REFUSED", error.message);
      }
      throw error;
    }
    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: "finance.tax.assess",
      module: "finance",
      entityType: "CompanyTaxCalculation",
      entityId: calculation.id,
      description: "Recorded external TRA assessment from desktop synchronization",
      newValue: { assessedAmount: String(assessed) },
    });
    return { id: operation.id, status: "applied", record: await readable(user, calculation.id) };
  } catch (error) {
    console.error("[desktop-sync] company tax operation failed", error);
    return {
      id: operation.id,
      status: "retry",
      error: "The server could not apply this tax change yet",
    };
  }
}
