import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import type { SessionUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/rbac";
import { canBypassMakerChecker, hasDepartmentAccess } from "@/lib/hr/access";
import {
  InsufficientStockError,
  stockSnapshot,
  withSerializable,
} from "@/lib/chemicals/ledger";
import { roundMoney } from "@/lib/finance/format";
import { ensureFinanceClearance } from "@/lib/finance/clearance";
import { serializeRow } from "./models";
import { deterministicWriteFailure } from "./write-errors";
import type { DesktopOperation, DesktopOperationResult } from "./protocol";
import { readableSelectFor, resourceDefinition } from "./resources";

const ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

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

function optionalText(value: unknown, max: number): string | null {
  const trimmed = text(value);
  return trimmed.length > 0 ? trimmed.slice(0, max) : null;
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

/** Movement id derived from the source row, shared by the desktop mirror. */
export function issueMovementId(lineId: string): string {
  return `cm-${lineId}`;
}

export function chemicalSaleFinanceId(saleId: string): string {
  return `cfs-${saleId}`;
}

export function chemicalSaleLineId(saleId: string): string {
  return `cfl-${saleId}`;
}

export function chemicalSaleClearanceId(saleId: string): string {
  return `fc-${saleId}`;
}

async function readable(
  user: SessionUser,
  resource: "ChemicalIssue" | "ChemicalIssueLine" | "ChemicalSale",
  id: string,
): Promise<Record<string, unknown> | null> {
  const definition = resourceDefinition(resource);
  if (!definition) return null;
  const select = readableSelectFor(user, definition);
  const row =
    resource === "ChemicalIssue"
      ? await prisma.chemicalIssue.findUnique({ where: { id }, select })
      : resource === "ChemicalIssueLine"
        ? await prisma.chemicalIssueLine.findUnique({ where: { id }, select })
        : await prisma.chemicalSale.findUnique({ where: { id }, select });
  return row ? serializeRow(resource, row as unknown as Record<string, unknown>) : null;
}

type ParsedIssueLine = { id: string; batchId: string; quantity: number };

function parseIssueLines(
  value: unknown,
): { ok: true; lines: ParsedIssueLine[] } | { ok: false; error: string } {
  if (!Array.isArray(value) || value.length === 0) {
    return { ok: false, error: "Add at least one issue line." };
  }
  if (value.length > 200) return { ok: false, error: "This issue has too many lines." };
  const lines: ParsedIssueLine[] = [];
  const seen = new Set<string>();
  for (const raw of value) {
    if (typeof raw !== "object" || raw === null) {
      return { ok: false, error: "One of the issue lines is invalid." };
    }
    const line = raw as Record<string, unknown>;
    const id = text(line.id);
    const batchId = text(line.batchId);
    const quantity = toNumber(line.quantity);
    if (!ID_PATTERN.test(id)) return { ok: false, error: "One of the issue lines is invalid." };
    if (!ID_PATTERN.test(batchId)) return { ok: false, error: "Select a valid batch." };
    if (quantity === null || quantity <= 0 || quantity > 1_000_000) {
      return { ok: false, error: "Enter a quantity greater than zero." };
    }
    if (seen.has(batchId)) {
      return { ok: false, error: "The same batch appears twice on this issue." };
    }
    seen.add(batchId);
    lines.push({ id, batchId, quantity });
  }
  return { ok: true, lines };
}

function batchesToCheck(lines: { batchId: string }[]): string[] {
  return [...new Set(lines.map((line) => line.batchId))];
}

/**
 * Chemical issues reserve stock when they are requested and remove it when
 * approved. This mirrors `/chemicals/actions.ts`: request needs available stock,
 * approval frees the request's own reservation and posts an ISSUE movement.
 */
export async function applyChemicalIssueOperation(
  user: SessionUser,
  operation: DesktopOperation,
): Promise<DesktopOperationResult> {
  const definition = resourceDefinition("ChemicalIssue");
  if (!definition?.write) {
    return rejected(operation, "READ_ONLY_RESOURCE", "Chemical issues are unavailable.");
  }
  if (!hasDepartmentAccess(user, "chemicals")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to manage the chemical store.");
  }
  if (operation.type === "DELETE") {
    return rejected(operation, "DELETE_NOT_SUPPORTED", "A chemical issue is never deleted.");
  }

  try {
    if (operation.type === "CREATE") {
      if (!hasPermission(user, "chemical.issues.create")) {
        return rejected(operation, "FORBIDDEN", "You are not allowed to request chemical issues.");
      }
      const existing = await prisma.chemicalIssue.findUnique({ where: { id: operation.recordId } });
      if (existing) {
        return { id: operation.id, status: "duplicate", record: await readable(user, "ChemicalIssue", existing.id) };
      }

      const payload = (operation.payload ?? {}) as Record<string, unknown>;
      const issueDate = toDate(payload.issueDate);
      if (!issueDate) return rejected(operation, "VALIDATION", "Select the issue date.");
      const requestedFor = text(payload.requestedFor);
      if (requestedFor.length < 2 || requestedFor.length > 120) {
        return rejected(operation, "VALIDATION", "Enter who the issue is for.");
      }
      const parsedLines = parseIssueLines(payload.lines);
      if (!parsedLines.ok) return rejected(operation, "VALIDATION", parsedLines.error);
      const lines = parsedLines.lines;

      const batches = await prisma.chemicalBatch.findMany({
        where: { id: { in: batchesToCheck(lines) } },
        select: { id: true },
      });
      if (batches.length !== batchesToCheck(lines).length) {
        return rejected(operation, "VALIDATION", "Select a valid batch.");
      }

      try {
        await withSerializable(async (tx) => {
          const { balances, reservations } = await stockSnapshot(tx, batchesToCheck(lines));
          const requested = new Map<string, number>();
          for (const line of lines) {
            requested.set(line.batchId, (requested.get(line.batchId) ?? 0) + line.quantity);
          }
          for (const [batchId, quantity] of requested) {
            const available = (balances.get(batchId) ?? 0) - (reservations.get(batchId) ?? 0);
            if (quantity > available + 1e-9) throw new InsufficientStockError();
          }
          await tx.chemicalIssue.create({
            data: {
              id: operation.recordId,
              issueDate,
              requestedFor,
              purpose: optionalText(payload.purpose, 500),
              notes: optionalText(payload.notes, 2_000),
              status: "PENDING",
              requestedById: user.id,
              lines: {
                create: lines.map((line) => ({
                  id: line.id,
                  batchId: line.batchId,
                  quantity: String(line.quantity),
                })),
              },
            },
          });
        });
      } catch (error) {
        if (error instanceof InsufficientStockError) {
          return rejected(operation, "INSUFFICIENT_STOCK", "There is not enough stock for this issue.");
        }
        throw error;
      }

      await recordAudit({
        actorId: user.id,
        actorEmail: user.email,
        action: "chemicals.issue.create",
        module: "chemicals",
        entityType: "ChemicalIssue",
        entityId: operation.recordId,
        description: `Requested chemical issue for ${requestedFor} (${lines.length} line${lines.length === 1 ? "" : "s"}) from desktop synchronization`,
        newValue: { requestedFor, lines: lines.length },
      });
      return { id: operation.id, status: "applied", record: await readable(user, "ChemicalIssue", operation.recordId) };
    }

    // UPDATE: approval posts the ISSUE movements; rejection stores the note.
    if (!hasPermission(user, "chemical.issues.approve")) {
      return rejected(operation, "FORBIDDEN", "You are not allowed to decide chemical issues.");
    }
    const payload = (operation.payload ?? {}) as Record<string, unknown>;
    const decision = text(payload.status).toUpperCase();
    if (decision !== "APPROVED" && decision !== "REJECTED") {
      return rejected(operation, "VALIDATION", "Only approving or rejecting a pending issue is supported.");
    }
    const issue = await prisma.chemicalIssue.findUnique({
      where: { id: operation.recordId },
      include: { lines: true },
    });
    if (!issue) {
      return { id: operation.id, status: "conflict", record: null, code: "MISSING_RECORD" };
    }
    if (issue.status === decision) {
      return { id: operation.id, status: "duplicate", record: await readable(user, "ChemicalIssue", issue.id) };
    }
    if (issue.status !== "PENDING") {
      return rejected(operation, "INVALID_TRANSITION", "This issue has already been decided.");
    }
    if (issue.requestedById === user.id && !canBypassMakerChecker(user)) {
      return rejected(operation, "SAME_APPROVER", "You cannot decide an issue you requested.");
    }
    const decisionNote = optionalText(payload.decisionNote, 1_000);

    try {
      // The website re-reads the issue inside the transaction so a line added
      // while it was pending cannot be approved without a movement.
      await withSerializable(async (tx) => {
        const current = await tx.chemicalIssue.findUnique({
          where: { id: issue.id },
          include: { lines: true },
        });
        if (!current) throw new IssueMissingError();
        if (current.status !== "PENDING") throw new IssueTransitionError();
        if (current.requestedById === user.id && !canBypassMakerChecker(user)) {
          throw new IssueSelfApprovalError();
        }

        if (decision === "APPROVED") {
          const batchIds = batchesToCheck(current.lines);
          const batchRows = await tx.chemicalBatch.findMany({
            where: { id: { in: batchIds } },
            select: { id: true, chemicalId: true },
          });
          const chemicalByBatch = new Map(batchRows.map((row) => [row.id, row.chemicalId]));
          const { balances, reservations } = await stockSnapshot(tx, batchIds);
          const ownReservations = new Map<string, number>();
          for (const line of current.lines) {
            ownReservations.set(line.batchId, (ownReservations.get(line.batchId) ?? 0) + Number(line.quantity));
          }
          const posted = new Map<string, number>();
          for (const line of current.lines) {
            const balance = balances.get(line.batchId) ?? 0;
            const reservedForOthers = Math.max(
              0,
              (reservations.get(line.batchId) ?? 0) - (ownReservations.get(line.batchId) ?? 0),
            );
            const alreadyPosted = posted.get(line.batchId) ?? 0;
            const quantity = Number(line.quantity);
            const available = balance - reservedForOthers - alreadyPosted;
            if (quantity > available + 1e-9) throw new InsufficientStockError();
            const balanceAfter = balance - alreadyPosted - quantity;
            posted.set(line.batchId, alreadyPosted + quantity);
            await tx.chemicalMovement.create({
              data: {
                id: issueMovementId(line.id),
                type: "ISSUE",
                chemicalId: chemicalByBatch.get(line.batchId) ?? "",
                batchId: line.batchId,
                quantity: line.quantity,
                balanceAfter: String(balanceAfter),
                sourceType: "issue",
                sourceId: current.id,
                note: current.purpose ?? `Issued to ${current.requestedFor}`,
                createdById: user.id,
              },
            });
          }
        }
        const updated = await tx.chemicalIssue.updateMany({
          where: { id: current.id, status: "PENDING" },
          data: {
            status: decision as "APPROVED" | "REJECTED",
            decidedById: user.id,
            decidedAt: new Date(),
            decisionNote: decision === "REJECTED" ? decisionNote : current.decisionNote,
          },
        });
        if (updated.count === 0) throw new IssueTransitionError();
      });
    } catch (error) {
      if (error instanceof InsufficientStockError) {
        return rejected(operation, "INSUFFICIENT_STOCK", "There is not enough stock for this issue.");
      }
      if (error instanceof IssueMissingError) {
        return { id: operation.id, status: "conflict", record: null, code: "MISSING_RECORD" };
      }
      if (error instanceof IssueTransitionError) {
        return rejected(operation, "INVALID_TRANSITION", "This issue has already been decided.");
      }
      if (error instanceof IssueSelfApprovalError) {
        return rejected(operation, "SAME_APPROVER", "You cannot decide an issue you requested.");
      }
      const deterministic = deterministicWriteFailure(error);
      if (deterministic) return { id: operation.id, status: "rejected", ...deterministic };
      throw error;
    }

    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: decision === "APPROVED" ? "chemicals.issue.approve" : "chemicals.issue.reject",
      module: "chemicals",
      entityType: "ChemicalIssue",
      entityId: issue.id,
      description: `${decision === "APPROVED" ? "Approved" : "Rejected"} chemical issue for ${issue.requestedFor} from desktop synchronization`,
      oldValue: { status: issue.status },
      newValue: { status: decision, decisionNote },
    });
    return { id: operation.id, status: "applied", record: await readable(user, "ChemicalIssue", issue.id) };
  } catch (error) {
    const deterministic = deterministicWriteFailure(error);
    if (deterministic) return { id: operation.id, status: "rejected", ...deterministic };
    console.error("[desktop-sync] chemical issue operation failed", error);
    return { id: operation.id, status: "retry", error: "The server could not apply this issue yet" };
  }
}

/** Issue lines normally travel inside the issue; a standalone line is created once. */
export async function applyChemicalIssueLineOperation(
  user: SessionUser,
  operation: DesktopOperation,
): Promise<DesktopOperationResult> {
  const definition = resourceDefinition("ChemicalIssueLine");
  if (!definition?.write) {
    return rejected(operation, "READ_ONLY_RESOURCE", "Issue lines are unavailable.");
  }
  if (!hasDepartmentAccess(user, "chemicals")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to manage the chemical store.");
  }
  if (!hasPermission(user, "chemical.issues.create")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to request chemical issues.");
  }
  if (operation.type !== "CREATE") {
    return rejected(operation, "UNSUPPORTED_UPDATE", "An issue line cannot be changed after it is requested.");
  }

  try {
    const existing = await prisma.chemicalIssueLine.findUnique({ where: { id: operation.recordId } });
    if (existing) {
      return { id: operation.id, status: "duplicate", record: await readable(user, "ChemicalIssueLine", existing.id) };
    }
    const payload = (operation.payload ?? {}) as Record<string, unknown>;
    const issueId = text(payload.issueId);
    if (!ID_PATTERN.test(issueId)) {
      return rejected(operation, "VALIDATION", "Select a valid chemical issue.");
    }
    const issue = await prisma.chemicalIssue.findUnique({ where: { id: issueId } });
    if (!issue) {
      return { id: operation.id, status: "retry", error: "The issue has not reached the server yet" };
    }
    if (issue.requestedById !== user.id) {
      return rejected(operation, "FORBIDDEN", "You can only upload lines for an issue you requested.");
    }
    if (issue.status !== "PENDING") {
      return rejected(operation, "INVALID_TRANSITION", "This issue no longer accepts lines.");
    }

    const batchId = text(payload.batchId);
    const quantity = toNumber(payload.quantity);
    if (!ID_PATTERN.test(batchId)) return rejected(operation, "VALIDATION", "Select a valid batch.");
    if (quantity === null || quantity <= 0 || quantity > 1_000_000) {
      return rejected(operation, "VALIDATION", "Enter a quantity greater than zero.");
    }
    const batch = await prisma.chemicalBatch.findUnique({ where: { id: batchId }, select: { id: true } });
    if (!batch) return rejected(operation, "VALIDATION", "Select a valid batch.");
    const duplicateLine = await prisma.chemicalIssueLine.findFirst({
      where: { issueId, batchId },
      select: { id: true },
    });
    if (duplicateLine) {
      return rejected(operation, "VALIDATION", "This batch is already on the issue.");
    }

    const line = await prisma.chemicalIssueLine.create({
      data: {
        id: operation.recordId,
        issueId,
        batchId,
        quantity: String(quantity),
      },
      select: { id: true },
    });
    return { id: operation.id, status: "applied", record: await readable(user, "ChemicalIssueLine", line.id) };
  } catch (error) {
    const deterministic = deterministicWriteFailure(error);
    if (deterministic) return { id: operation.id, status: "rejected", ...deterministic };
    console.error("[desktop-sync] chemical issue line operation failed", error);
    return { id: operation.id, status: "retry", error: "The server could not record this issue line yet" };
  }
}

/**
 * Chemical sales are recorded once, reserve stock with the same rule as the
 * website and raise a Finance sale plus its clearance request. The decision is
 * taken in the Finance clearance queue, never on the sale itself.
 */
export async function applyChemicalSaleOperation(
  user: SessionUser,
  operation: DesktopOperation,
): Promise<DesktopOperationResult> {
  const definition = resourceDefinition("ChemicalSale");
  if (!definition?.write) {
    return rejected(operation, "READ_ONLY_RESOURCE", "Chemical sales are unavailable.");
  }
  if (!hasDepartmentAccess(user, "chemicals")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to record chemical sales.");
  }
  if (!hasPermission(user, "chemical.sales.create")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to record chemical sales.");
  }
  if (operation.type !== "CREATE") {
    return rejected(
      operation,
      "UNSUPPORTED_UPDATE",
      "A chemical sale is fixed once raised; Finance decides its clearance separately.",
    );
  }

  try {
    const existing = await prisma.chemicalSale.findUnique({ where: { id: operation.recordId } });
    if (existing) {
      return { id: operation.id, status: "duplicate", record: await readable(user, "ChemicalSale", existing.id) };
    }

    const payload = (operation.payload ?? {}) as Record<string, unknown>;
    const saleDate = toDate(payload.saleDate);
    if (!saleDate) return rejected(operation, "VALIDATION", "Select the sale date.");
    const customerName = text(payload.customerName);
    if (customerName.length < 2 || customerName.length > 120) {
      return rejected(operation, "VALIDATION", "Enter the customer.");
    }
    const batchId = text(payload.batchId);
    if (!ID_PATTERN.test(batchId)) return rejected(operation, "VALIDATION", "Select a valid batch.");
    const quantity = toNumber(payload.quantity);
    if (quantity === null || quantity <= 0 || quantity > 1_000_000) {
      return rejected(operation, "VALIDATION", "Enter a quantity greater than zero.");
    }
    const unitPrice = toNumber(payload.unitPriceTzs);
    if (unitPrice === null || unitPrice <= 0 || unitPrice > 1_000_000_000) {
      return rejected(operation, "VALIDATION", "Enter a unit price greater than zero.");
    }
    const customerContact = optionalText(payload.customerContact, 80);
    const financeTotal = roundMoney(quantity * unitPrice);

    try {
      await withSerializable(async (tx) => {
        const batch = await tx.chemicalBatch.findUnique({
          where: { id: batchId },
          include: { chemical: { select: { code: true, name: true } } },
        });
        if (!batch) throw new ChemicalSaleValidationError("Select a valid batch.");
        const { balances, reservations } = await stockSnapshot(tx, [batchId]);
        const available = (balances.get(batchId) ?? 0) - (reservations.get(batchId) ?? 0);
        if (quantity > available + 1e-9) throw new InsufficientStockError();

        await tx.chemicalSale.create({
          data: {
            id: operation.recordId,
            saleDate,
            customerName,
            customerContact,
            batchId,
            quantity: String(quantity),
            unitPriceTzs: String(unitPrice),
            status: "SUBMITTED",
            notes: optionalText(payload.notes, 2_000),
            createdById: user.id,
          },
        });

        const customer =
          (await tx.customer.findFirst({
            where: { name: { equals: customerName, mode: "insensitive" } },
          })) ??
          (await tx.customer.create({
            data: { name: customerName, phone: customerContact, createdById: user.id },
          }));

        await tx.financeSale.create({
          data: {
            id: chemicalSaleFinanceId(operation.recordId),
            customerId: customer.id,
            customerName: customer.name,
            customerPhone: customerContact ?? undefined,
            saleDate,
            status: "SUBMITTED",
            taxTreatment: "UNSPECIFIED",
            taxRate: "0",
            subtotal: String(financeTotal),
            discountTotal: "0",
            taxAmount: "0",
            total: String(financeTotal),
            sourceType: "chemical_sale",
            sourceId: operation.recordId,
            notes: optionalText(payload.notes, 2_000),
            createdById: user.id,
            lines: {
              create: [
                {
                  id: chemicalSaleLineId(operation.recordId),
                  description: `${batch.chemical.code} · ${batch.chemical.name}`,
                  quantity: String(quantity),
                  unitPrice: String(unitPrice),
                  discount: "0",
                  lineTotal: String(financeTotal),
                },
              ],
            },
          },
        });
        await ensureFinanceClearance(tx, {
          id: chemicalSaleClearanceId(operation.recordId),
          sourceType: "chemical_sale",
          sourceId: operation.recordId,
          departmentCode: "CHEM",
          description: `Chemical sale to ${customerName}`,
          amount: financeTotal,
          requestedById: user.id,
        });
      });
    } catch (error) {
      if (error instanceof InsufficientStockError) {
        return rejected(operation, "INSUFFICIENT_STOCK", "There is not enough stock for this sale.");
      }
      if (error instanceof ChemicalSaleValidationError) {
        return rejected(operation, "VALIDATION", error.message);
      }
      throw error;
    }

    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: "chemicals.sale.create",
      module: "chemicals",
      entityType: "ChemicalSale",
      entityId: operation.recordId,
      description: `Chemical sale of ${quantity} to ${customerName} from desktop synchronization`,
      newValue: { quantity: String(quantity), unitPriceTzs: String(unitPrice) },
    });
    return { id: operation.id, status: "applied", record: await readable(user, "ChemicalSale", operation.recordId) };
  } catch (error) {
    const deterministic = deterministicWriteFailure(error);
    if (deterministic) return { id: operation.id, status: "rejected", ...deterministic };
    console.error("[desktop-sync] chemical sale operation failed", error);
    return { id: operation.id, status: "retry", error: "The server could not record this sale yet" };
  }
}

class ChemicalSaleValidationError extends Error {}

class IssueMissingError extends Error {}

class IssueTransitionError extends Error {}

class IssueSelfApprovalError extends Error {}
