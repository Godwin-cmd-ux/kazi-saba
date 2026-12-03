import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import type { SessionUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/rbac";
import { canBypassMakerChecker, hasDepartmentAccess } from "@/lib/hr/access";
import { todayUtc } from "@/lib/hr/format";
import { roundMoney } from "@/lib/finance/format";
import { ensureFinanceClearance } from "@/lib/finance/clearance";
import { withSerializable } from "@/lib/finance/ledger";
import { workOrderNumber } from "@/lib/engineering/format";
import { serializeRow } from "./models";
import type { DesktopOperation, DesktopOperationResult } from "./protocol";
import { readableSelectFor, resourceDefinition } from "./resources";

type Validate = (
  definition: NonNullable<ReturnType<typeof resourceDefinition>>,
  payload: unknown,
  mode: "CREATE" | "UPDATE",
) => { ok: true; data: Record<string, unknown> } | { ok: false; code: string; error: string };

const TARGET_STATUSES = ["APPROVED", "CANCELLED", "IN_PROGRESS", "COMPLETED"] as const;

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

async function readable(user: SessionUser, id: string): Promise<Record<string, unknown> | null> {
  const definition = resourceDefinition("MaintenanceWorkOrder");
  if (!definition) return null;
  const row = await prisma.maintenanceWorkOrder.findUnique({
    where: { id },
    select: readableSelectFor(user, definition),
  });
  return row ? serializeRow("MaintenanceWorkOrder", row as unknown as Record<string, unknown>) : null;
}

/**
 * Maintenance work orders from the desktop follow the website's workflow:
 * raise (REQUESTED), approve or cancel, start (which marks the machine as under
 * maintenance) and complete (which restores the machine and books the expense
 * with Finance clearance when a cost is entered).
 */
export async function applyMaintenanceOperation(
  user: SessionUser,
  operation: DesktopOperation,
  validate: Validate,
): Promise<DesktopOperationResult> {
  const definition = resourceDefinition("MaintenanceWorkOrder");
  if (!definition?.write) {
    return rejected(operation, "READ_ONLY_RESOURCE", "Maintenance writes are unavailable.");
  }
  if (!hasDepartmentAccess(user, "engineering")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to manage maintenance work orders.");
  }
  if (operation.type === "DELETE") {
    return rejected(operation, "DELETE_NOT_SUPPORTED", "Work orders are cancelled, not deleted.");
  }

  try {
    if (operation.type === "CREATE") {
      if (!hasPermission(user, "engineering.maintenance.create")) {
        return rejected(operation, "FORBIDDEN", "You are not allowed to raise maintenance requests.");
      }
      const existing = await prisma.maintenanceWorkOrder.findUnique({
        where: { id: operation.recordId },
      });
      if (existing) {
        return { id: operation.id, status: "duplicate", record: await readable(user, existing.id) };
      }

      const payload = (operation.payload ?? {}) as Record<string, unknown>;
      const validation = validate(
        definition,
        {
          machineId: payload.machineId,
          title: payload.title,
          description: payload.description,
          priority: payload.priority,
        },
        "CREATE",
      );
      if (!validation.ok) return rejected(operation, validation.code, validation.error);
      const data = validation.data;

      if (!String(data.title ?? "").trim() || String(data.title).trim().length < 3) {
        return rejected(operation, "VALIDATION", "Enter a work order title.");
      }
      if (String(data.description ?? "").trim().length < 5) {
        return rejected(operation, "VALIDATION", "Describe the maintenance work.");
      }
      const machine = await prisma.machine.findUnique({
        where: { id: String(data.machineId) },
        select: { id: true, code: true },
      });
      if (!machine) return rejected(operation, "VALIDATION", "Select a valid machine.");

      const order = await prisma.maintenanceWorkOrder.create({
        data: {
          id: operation.recordId,
          machineId: machine.id,
          title: String(data.title).trim(),
          description: String(data.description).trim(),
          priority: data.priority as never,
          status: "REQUESTED",
          requestedById: user.id,
        },
      });
      await recordAudit({
        actorId: user.id,
        actorEmail: user.email,
        action: "engineering.maintenance.create",
        module: "engineering",
        entityType: "MaintenanceWorkOrder",
        entityId: order.id,
        description: `Raised maintenance request for ${machine.code}: ${order.title} from desktop synchronization`,
        newValue: { machine: machine.code, priority: order.priority },
      });
      return { id: operation.id, status: "applied", record: await readable(user, order.id) };
    }

    // UPDATE: a workflow transition chosen by the user.
    const order = await prisma.maintenanceWorkOrder.findUnique({
      where: { id: operation.recordId },
      include: { machine: { select: { id: true, code: true, status: true } } },
    });
    if (!order) {
      return { id: operation.id, status: "conflict", record: null, code: "MISSING_RECORD" };
    }

    const payload = (operation.payload ?? {}) as Record<string, unknown>;
    const target = text(payload.status).toUpperCase();
    if (!(TARGET_STATUSES as readonly string[]).includes(target)) {
      return rejected(operation, "VALIDATION", "Select a valid maintenance action.");
    }
    if (order.status === target) {
      return { id: operation.id, status: "duplicate", record: await readable(user, order.id) };
    }
    if (operation.baseVersion && order.updatedAt.toISOString() !== operation.baseVersion) {
      return {
        id: operation.id,
        status: "conflict",
        record: await readable(user, order.id),
        code: "VERSION_MISMATCH",
        error: "The cloud work order changed after this desktop edited it",
      };
    }

    if (target === "APPROVED" || target === "CANCELLED") {
      if (!hasPermission(user, "engineering.maintenance.approve")) {
        return rejected(operation, "FORBIDDEN", "You are not allowed to decide maintenance requests.");
      }
      if (order.status !== "REQUESTED") {
        return rejected(operation, "INVALID_TRANSITION", "This work order has already been decided.");
      }
      if (
        target === "APPROVED" &&
        order.requestedById === user.id &&
        !canBypassMakerChecker(user)
      ) {
        return rejected(operation, "SELF_APPROVAL", "You cannot approve a work order you requested.");
      }

      const updated = await prisma.maintenanceWorkOrder.update({
        where: { id: order.id },
        data:
          target === "APPROVED"
            ? { status: "APPROVED", approvedById: user.id, approvedAt: new Date() }
            : { status: "CANCELLED" },
      });
      await recordAudit({
        actorId: user.id,
        actorEmail: user.email,
        action:
          target === "APPROVED"
            ? "engineering.maintenance.approve"
            : "engineering.maintenance.cancel",
        module: "engineering",
        entityType: "MaintenanceWorkOrder",
        entityId: order.id,
        description:
          target === "APPROVED"
            ? `Approved maintenance work order for ${order.machine.code}: ${order.title} from desktop synchronization`
            : `Cancelled maintenance work order ${order.title} from desktop synchronization`,
        oldValue: { status: order.status },
        newValue: { status: updated.status },
      });
      return { id: operation.id, status: "applied", record: await readable(user, order.id) };
    }

    if (!hasPermission(user, "engineering.maintenance.complete")) {
      return rejected(operation, "FORBIDDEN", "You are not allowed to carry out maintenance work.");
    }

    if (target === "IN_PROGRESS") {
      if (order.status !== "APPROVED") {
        return rejected(operation, "INVALID_TRANSITION", "Only approved work orders can be started.");
      }
      await prisma.$transaction([
        prisma.maintenanceWorkOrder.update({
          where: { id: order.id },
          data: { status: "IN_PROGRESS", startedAt: new Date() },
        }),
        prisma.machine.update({
          where: { id: order.machineId },
          data: { status: "UNDER_MAINTENANCE" },
        }),
      ]);
      await recordAudit({
        actorId: user.id,
        actorEmail: user.email,
        action: "engineering.maintenance.start",
        module: "engineering",
        entityType: "MaintenanceWorkOrder",
        entityId: order.id,
        description: `Started maintenance work on ${order.machine.code}: ${order.title} from desktop synchronization`,
        oldValue: { status: order.status, machineStatus: order.machine.status },
        newValue: { status: "IN_PROGRESS", machineStatus: "UNDER_MAINTENANCE" },
      });
      return { id: operation.id, status: "applied", record: await readable(user, order.id) };
    }

    // COMPLETED
    if (order.status !== "IN_PROGRESS") {
      return rejected(operation, "INVALID_TRANSITION", "Only work in progress can be completed.");
    }
    const resolution = text(payload.resolution);
    if (resolution.length < 3) {
      return rejected(operation, "VALIDATION", "Enter the resolution.");
    }
    const cost = toNumber(payload.costTzs) ?? 0;
    if (cost < 0 || cost > 100_000_000) {
      return rejected(operation, "VALIDATION", "Enter a valid cost.");
    }
    const payee = text(payload.payee);
    if (cost > 0 && payee.length < 2) {
      return rejected(operation, "VALIDATION", "Enter the payee for the maintenance cost.");
    }

    const outcome = await withSerializable(async (tx) => {
      const current = await tx.maintenanceWorkOrder.findUnique({
        where: { id: order.id },
        include: { machine: true },
      });
      if (!current || current.status !== "IN_PROGRESS") return "unavailable" as const;

      const updated = await tx.maintenanceWorkOrder.updateMany({
        where: { id: current.id, status: "IN_PROGRESS" },
        data: {
          status: "COMPLETED",
          completedAt: new Date(),
          resolution,
          costTzs: cost > 0 ? String(roundMoney(cost)) : undefined,
        },
      });
      if (updated.count === 0) return "unavailable" as const;

      if (current.machine.status === "UNDER_MAINTENANCE") {
        await tx.machine.update({
          where: { id: current.machineId },
          data: { status: "OPERATIONAL" },
        });
      }

      const amount = roundMoney(cost);
      if (amount <= 0) return { expenseId: null as string | null };

      const department = await tx.department.findUnique({
        where: { code: "ENG" },
        select: { id: true },
      });
      const reference = workOrderNumber(current.seq);
      const expense = await tx.expense.create({
        data: {
          expenseDate: todayUtc(),
          category: "MAINTENANCE",
          departmentId: department?.id ?? null,
          payee,
          description: `${reference}: ${current.title}`,
          amount: String(amount),
          supportingRef: reference,
          createdById: user.id,
        },
      });
      await ensureFinanceClearance(tx, {
        sourceType: "expense",
        sourceId: expense.id,
        departmentCode: "ENG",
        description: `Maintenance ${reference}: ${current.title}`,
        amount,
        requestedById: user.id,
      });
      return { expenseId: expense.id };
    });

    if (outcome === "unavailable") {
      return rejected(operation, "INVALID_TRANSITION", "This work order is no longer in progress.");
    }

    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: "engineering.maintenance.complete",
      module: "engineering",
      entityType: "MaintenanceWorkOrder",
      entityId: order.id,
      description: `Completed maintenance work on ${order.machine.code}: ${order.title} from desktop synchronization`,
      oldValue: { status: order.status },
      newValue: { status: "COMPLETED", resolution, costTzs: cost, expenseId: outcome.expenseId },
    });
    return { id: operation.id, status: "applied", record: await readable(user, order.id) };
  } catch (error) {
    console.error("[desktop-sync] maintenance operation failed", error);
    return {
      id: operation.id,
      status: "retry",
      error: "The server could not apply this maintenance change yet",
    };
  }
}
