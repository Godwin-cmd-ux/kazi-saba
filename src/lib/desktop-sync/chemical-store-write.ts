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
import { serializeRow } from "./models";
import { deterministicWriteFailure } from "./write-errors";
import type { DesktopOperation, DesktopOperationResult } from "./protocol";
import { readableSelectFor, resourceDefinition } from "./resources";

const ADJUSTMENT_TYPES = ["POSITIVE", "NEGATIVE"] as const;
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

/** Stored ids for the ledger rows a posting creates, shared by both sides. */
export function receiptBatchId(lineId: string): string {
  return `cb-${lineId}`;
}

export function receiptMovementId(lineId: string): string {
  return `cm-${lineId}`;
}

export function adjustmentMovementId(adjustmentId: string): string {
  return `cm-${adjustmentId}`;
}

async function readable(
  user: SessionUser,
  resource: "ChemicalReceipt" | "ChemicalReceiptLine" | "ChemicalAdjustment",
  id: string,
): Promise<Record<string, unknown> | null> {
  const definition = resourceDefinition(resource);
  if (!definition) return null;
  const select = readableSelectFor(user, definition);
  const row =
    resource === "ChemicalReceipt"
      ? await prisma.chemicalReceipt.findUnique({ where: { id }, select })
      : resource === "ChemicalReceiptLine"
        ? await prisma.chemicalReceiptLine.findUnique({ where: { id }, select })
        : await prisma.chemicalAdjustment.findUnique({ where: { id }, select });
  return row ? serializeRow(resource, row as unknown as Record<string, unknown>) : null;
}

type ParsedReceiptLine = {
  id: string;
  chemicalId: string;
  batchNumber: string;
  locationId: string;
  quantity: number;
  expiryDate: Date | null;
  sdsVersion: string | null;
  unitCostTzs: number | null;
};

function parseReceiptLines(
  value: unknown,
): { ok: true; lines: ParsedReceiptLine[] } | { ok: false; error: string } {
  if (!Array.isArray(value) || value.length === 0) {
    return { ok: false, error: "Add at least one receipt line." };
  }
  if (value.length > 200) return { ok: false, error: "This receipt has too many lines." };

  const lines: ParsedReceiptLine[] = [];
  const seen = new Set<string>();
  for (const raw of value) {
    if (typeof raw !== "object" || raw === null) {
      return { ok: false, error: "One of the receipt lines is invalid." };
    }
    const line = raw as Record<string, unknown>;
    const id = text(line.id);
    const chemicalId = text(line.chemicalId);
    const batchNumber = text(line.batchNumber);
    const locationId = text(line.locationId);
    const quantity = toNumber(line.quantity);
    if (!ID_PATTERN.test(id)) return { ok: false, error: "One of the receipt lines is invalid." };
    if (!chemicalId || !locationId) return { ok: false, error: "Select a chemical and a location." };
    if (!batchNumber || batchNumber.length > 40) {
      return { ok: false, error: "Enter a batch number of 1–40 characters." };
    }
    if (quantity === null || quantity <= 0 || quantity > 1_000_000) {
      return { ok: false, error: "Enter a quantity greater than zero." };
    }
    const expiryRaw = line.expiryDate;
    const expiryDate = expiryRaw === null || expiryRaw === undefined || expiryRaw === ""
      ? null
      : toDate(expiryRaw);
    if (expiryDate === null && expiryRaw !== null && expiryRaw !== undefined && expiryRaw !== "") {
      return { ok: false, error: "Enter a valid expiry date." };
    }
    const unitCost = toNumber(line.unitCostTzs);
    const key = `${chemicalId}::${batchNumber.toLowerCase()}`;
    if (seen.has(key)) {
      return { ok: false, error: "The same chemical and batch appear twice on this receipt." };
    }
    seen.add(key);
    lines.push({
      id,
      chemicalId,
      batchNumber,
      locationId,
      quantity,
      expiryDate,
      sdsVersion: optionalText(line.sdsVersion, 40),
      unitCostTzs: unitCost !== null && unitCost >= 0 ? unitCost : null,
    });
  }
  return { ok: true, lines };
}

/**
 * Goods receipts are recorded once and then posted to the stock ledger by a
 * second person. The posting creates the batch and its RECEIPT movement in the
 * same transaction, exactly as `/chemicals/actions.ts` does on the website.
 */
export async function applyChemicalReceiptOperation(
  user: SessionUser,
  operation: DesktopOperation,
): Promise<DesktopOperationResult> {
  const definition = resourceDefinition("ChemicalReceipt");
  if (!definition?.write) {
    return rejected(operation, "READ_ONLY_RESOURCE", "Chemical receipts are unavailable.");
  }
  if (!hasDepartmentAccess(user, "chemicals")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to manage the chemical store.");
  }
  if (operation.type === "DELETE") {
    return rejected(operation, "DELETE_NOT_SUPPORTED", "A goods receipt is never deleted.");
  }

  try {
    if (operation.type === "CREATE") {
      if (!hasPermission(user, "chemical.receipts.create")) {
        return rejected(operation, "FORBIDDEN", "You are not allowed to record goods receipts.");
      }
      const existing = await prisma.chemicalReceipt.findUnique({ where: { id: operation.recordId } });
      if (existing) {
        return { id: operation.id, status: "duplicate", record: await readable(user, "ChemicalReceipt", existing.id) };
      }

      const payload = (operation.payload ?? {}) as Record<string, unknown>;
      const receivedDate = toDate(payload.receivedDate);
      if (!receivedDate) return rejected(operation, "VALIDATION", "Select the receipt date.");
      const supplierName = text(payload.supplierName);
      if (supplierName.length < 2 || supplierName.length > 120) {
        return rejected(operation, "VALIDATION", "Enter the supplier's name.");
      }
      const parsedLines = parseReceiptLines(payload.lines);
      if (!parsedLines.ok) return rejected(operation, "VALIDATION", parsedLines.error);
      const lines = parsedLines.lines;

      const chemicalIds = [...new Set(lines.map((line) => line.chemicalId))];
      const locationIds = [...new Set(lines.map((line) => line.locationId))];
      const [chemicals, locations] = await Promise.all([
        prisma.chemical.findMany({ where: { id: { in: chemicalIds } }, select: { id: true } }),
        prisma.location.findMany({ where: { id: { in: locationIds } }, select: { id: true } }),
      ]);
      if (chemicals.length !== chemicalIds.length || locations.length !== locationIds.length) {
        return rejected(operation, "VALIDATION", "Select a valid chemical and location.");
      }

      const existingBatches = await prisma.chemicalBatch.findMany({
        where: { OR: lines.map((line) => ({ chemicalId: line.chemicalId, batchNumber: line.batchNumber })) },
        select: { chemicalId: true, batchNumber: true },
      });
      if (existingBatches.length > 0) {
        return rejected(operation, "BATCH_EXISTS", "A batch with this number already exists for the chemical.");
      }

      const receipt = await prisma.chemicalReceipt.create({
        data: {
          id: operation.recordId,
          receivedDate,
          supplierName,
          deliveryNoteRef: optionalText(payload.deliveryNoteRef, 80),
          notes: optionalText(payload.notes, 2_000),
          status: "PENDING",
          createdById: user.id,
          lines: {
            create: lines.map((line) => ({
              id: line.id,
              chemicalId: line.chemicalId,
              batchNumber: line.batchNumber,
              locationId: line.locationId,
              quantity: String(line.quantity),
              expiryDate: line.expiryDate,
              sdsVersion: line.sdsVersion,
              unitCostTzs: line.unitCostTzs !== null ? String(line.unitCostTzs) : null,
            })),
          },
        },
        select: { id: true },
      });

      await recordAudit({
        actorId: user.id,
        actorEmail: user.email,
        action: "chemicals.receipt.create",
        module: "chemicals",
        entityType: "ChemicalReceipt",
        entityId: receipt.id,
        description: `Recorded goods receipt from ${supplierName} (${lines.length} line${lines.length === 1 ? "" : "s"}) from desktop synchronization`,
        newValue: { supplier: supplierName, lines: lines.length },
      });
      return { id: operation.id, status: "applied", record: await readable(user, "ChemicalReceipt", receipt.id) };
    }

    // UPDATE: the only transition is PENDING → POSTED, and never by the maker.
    if (!hasPermission(user, "chemical.receipts.post")) {
      return rejected(operation, "FORBIDDEN", "You are not allowed to post goods receipts.");
    }
    const payload = (operation.payload ?? {}) as Record<string, unknown>;
    if (text(payload.status).toUpperCase() !== "POSTED") {
      return rejected(operation, "VALIDATION", "Only posting a pending receipt is supported.");
    }
    const receipt = await prisma.chemicalReceipt.findUnique({
      where: { id: operation.recordId },
      include: { lines: true },
    });
    if (!receipt) {
      return { id: operation.id, status: "conflict", record: null, code: "MISSING_RECORD" };
    }
    if (receipt.status === "POSTED") {
      return { id: operation.id, status: "duplicate", record: await readable(user, "ChemicalReceipt", receipt.id) };
    }
    if (receipt.status !== "PENDING") {
      return rejected(operation, "INVALID_TRANSITION", "This receipt can no longer be posted.");
    }
    if (receipt.createdById === user.id && !canBypassMakerChecker(user)) {
      return rejected(operation, "SAME_APPROVER", "You cannot post a receipt you recorded.");
    }

    try {
      await withSerializable(async (tx) => {
        for (const line of receipt.lines) {
          const batch = await tx.chemicalBatch.create({
            data: {
              id: receiptBatchId(line.id),
              chemicalId: line.chemicalId,
              batchNumber: line.batchNumber,
              locationId: line.locationId,
              supplierName: receipt.supplierName,
              receivedAt: receipt.receivedDate,
              expiryDate: line.expiryDate,
              sdsVersion: line.sdsVersion,
              unitCostTzs: line.unitCostTzs,
            },
          });
          await tx.chemicalMovement.create({
            data: {
              id: receiptMovementId(line.id),
              type: "RECEIPT",
              chemicalId: line.chemicalId,
              batchId: batch.id,
              quantity: line.quantity,
              balanceAfter: line.quantity,
              sourceType: "receipt",
              sourceId: receipt.id,
              note: `Goods receipt from ${receipt.supplierName}`,
              createdById: user.id,
            },
          });
          await tx.chemicalReceiptLine.update({
            where: { id: line.id },
            data: { batchId: batch.id },
          });
        }
        await tx.chemicalReceipt.update({
          where: { id: receipt.id },
          data: { status: "POSTED", postedById: user.id, postedAt: new Date() },
        });
      });
    } catch (error) {
      const deterministic = deterministicWriteFailure(error);
      if (deterministic) return { id: operation.id, status: "rejected", ...deterministic };
      throw error;
    }

    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: "chemicals.receipt.post",
      module: "chemicals",
      entityType: "ChemicalReceipt",
      entityId: receipt.id,
      description: `Posted goods receipt from ${receipt.supplierName} to the stock ledger from desktop synchronization`,
      oldValue: { status: receipt.status },
      newValue: { status: "POSTED", lines: receipt.lines.length },
    });
    return { id: operation.id, status: "applied", record: await readable(user, "ChemicalReceipt", receipt.id) };
  } catch (error) {
    const deterministic = deterministicWriteFailure(error);
    if (deterministic) return { id: operation.id, status: "rejected", ...deterministic };
    console.error("[desktop-sync] chemical receipt operation failed", error);
    return { id: operation.id, status: "retry", error: "The server could not apply this receipt yet" };
  }
}

/**
 * Receipt lines normally travel inside the receipt's create operation. The
 * locally stored line rows are uploaded too; those are acknowledged as
 * duplicates once the receipt has created them.
 */
export async function applyChemicalReceiptLineOperation(
  user: SessionUser,
  operation: DesktopOperation,
): Promise<DesktopOperationResult> {
  const definition = resourceDefinition("ChemicalReceiptLine");
  if (!definition?.write) {
    return rejected(operation, "READ_ONLY_RESOURCE", "Receipt lines are unavailable.");
  }
  if (!hasDepartmentAccess(user, "chemicals")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to manage the chemical store.");
  }
  if (!hasPermission(user, "chemical.receipts.create")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to record goods receipts.");
  }
  if (operation.type !== "CREATE") {
    return rejected(operation, "UNSUPPORTED_UPDATE", "A receipt line cannot be changed after it is recorded.");
  }

  try {
    const existing = await prisma.chemicalReceiptLine.findUnique({ where: { id: operation.recordId } });
    if (existing) {
      return { id: operation.id, status: "duplicate", record: await readable(user, "ChemicalReceiptLine", existing.id) };
    }
    const payload = (operation.payload ?? {}) as Record<string, unknown>;
    const receiptId = text(payload.receiptId);
    if (!ID_PATTERN.test(receiptId)) {
      return rejected(operation, "VALIDATION", "Select a valid goods receipt.");
    }
    const receipt = await prisma.chemicalReceipt.findUnique({ where: { id: receiptId } });
    if (!receipt) {
      // The receipt's own create operation may not have landed yet.
      return { id: operation.id, status: "retry", error: "The receipt has not reached the server yet" };
    }
    if (receipt.createdById !== user.id && !canBypassMakerChecker(user)) {
      return rejected(operation, "FORBIDDEN", "You can only upload lines for a receipt you recorded.");
    }
    if (receipt.status !== "PENDING") {
      return rejected(operation, "INVALID_TRANSITION", "This receipt no longer accepts lines.");
    }

    const chemicalId = text(payload.chemicalId);
    const locationId = text(payload.locationId);
    const batchNumber = text(payload.batchNumber);
    const quantity = toNumber(payload.quantity);
    if (!ID_PATTERN.test(chemicalId) || !ID_PATTERN.test(locationId)) {
      return rejected(operation, "VALIDATION", "Select a valid chemical and location.");
    }
    if (!batchNumber || batchNumber.length > 40) {
      return rejected(operation, "VALIDATION", "Enter a batch number of 1–40 characters.");
    }
    if (quantity === null || quantity <= 0 || quantity > 1_000_000) {
      return rejected(operation, "VALIDATION", "Enter a quantity greater than zero.");
    }
    const expiryRaw = payload.expiryDate;
    const expiryDate =
      expiryRaw === null || expiryRaw === undefined || expiryRaw === "" ? null : toDate(expiryRaw);
    if (expiryDate === null && expiryRaw !== null && expiryRaw !== undefined && expiryRaw !== "") {
      return rejected(operation, "VALIDATION", "Enter a valid expiry date.");
    }
    const unitCost = toNumber(payload.unitCostTzs);
    if (unitCost !== null && unitCost < 0) {
      return rejected(operation, "VALIDATION", "Enter a valid unit cost.");
    }

    const [chemical, location] = await Promise.all([
      prisma.chemical.findUnique({ where: { id: chemicalId }, select: { id: true } }),
      prisma.location.findUnique({ where: { id: locationId }, select: { id: true } }),
    ]);
    if (!chemical || !location) {
      return rejected(operation, "VALIDATION", "Select a valid chemical and location.");
    }
    const duplicateLine = await prisma.chemicalReceiptLine.findFirst({
      where: { receiptId, chemicalId, batchNumber: { equals: batchNumber, mode: "insensitive" } },
      select: { id: true },
    });
    if (duplicateLine) {
      return rejected(operation, "VALIDATION", "This chemical and batch is already on the receipt.");
    }
    const existingBatch = await prisma.chemicalBatch.findFirst({
      where: { chemicalId, batchNumber: { equals: batchNumber, mode: "insensitive" } },
      select: { id: true },
    });
    if (existingBatch) {
      return rejected(
        operation,
        "BATCH_EXISTS",
        "A batch with this number already exists for the chemical.",
      );
    }

    const line = await prisma.chemicalReceiptLine.create({
      data: {
        id: operation.recordId,
        receiptId,
        chemicalId,
        batchNumber,
        locationId,
        quantity: String(quantity),
        expiryDate,
        sdsVersion: optionalText(payload.sdsVersion, 40),
        unitCostTzs: unitCost !== null ? String(unitCost) : null,
      },
      select: { id: true },
    });
    return { id: operation.id, status: "applied", record: await readable(user, "ChemicalReceiptLine", line.id) };
  } catch (error) {
    const deterministic = deterministicWriteFailure(error);
    if (deterministic) return { id: operation.id, status: "rejected", ...deterministic };
    console.error("[desktop-sync] chemical receipt line operation failed", error);
    return { id: operation.id, status: "retry", error: "The server could not record this receipt line yet" };
  }
}

/**
 * Stock adjustments are requested once and then approved or rejected by a
 * second person. Approval posts the ADJUSTMENT movement; a negative adjustment
 * may not consume stock reserved for a pending issue or sale.
 */
export async function applyChemicalAdjustmentOperation(
  user: SessionUser,
  operation: DesktopOperation,
): Promise<DesktopOperationResult> {
  const definition = resourceDefinition("ChemicalAdjustment");
  if (!definition?.write) {
    return rejected(operation, "READ_ONLY_RESOURCE", "Chemical adjustments are unavailable.");
  }
  if (!hasDepartmentAccess(user, "chemicals")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to manage the chemical store.");
  }
  if (operation.type === "DELETE") {
    return rejected(operation, "DELETE_NOT_SUPPORTED", "A stock adjustment is never deleted.");
  }

  try {
    if (operation.type === "CREATE") {
      if (!hasPermission(user, "chemical.adjustments.create")) {
        return rejected(operation, "FORBIDDEN", "You are not allowed to request stock adjustments.");
      }
      const existing = await prisma.chemicalAdjustment.findUnique({ where: { id: operation.recordId } });
      if (existing) {
        return { id: operation.id, status: "duplicate", record: await readable(user, "ChemicalAdjustment", existing.id) };
      }

      const payload = (operation.payload ?? {}) as Record<string, unknown>;
      const adjustmentDate = toDate(payload.adjustmentDate);
      if (!adjustmentDate) return rejected(operation, "VALIDATION", "Select the adjustment date.");
      const batchId = text(payload.batchId);
      if (!ID_PATTERN.test(batchId)) {
        return rejected(operation, "VALIDATION", "Select a valid batch.");
      }
      const type = text(payload.type).toUpperCase() || "POSITIVE";
      if (!(ADJUSTMENT_TYPES as readonly string[]).includes(type)) {
        return rejected(operation, "VALIDATION", "Select a valid adjustment type.");
      }
      const quantity = toNumber(payload.quantity);
      if (quantity === null || quantity <= 0 || quantity > 1_000_000) {
        return rejected(operation, "VALIDATION", "Enter a quantity greater than zero.");
      }
      const reason = text(payload.reason);
      if (reason.length < 5 || reason.length > 1_000) {
        return rejected(operation, "VALIDATION", "Enter a reason of 5–1,000 characters.");
      }
      const batch = await prisma.chemicalBatch.findUnique({ where: { id: batchId }, select: { id: true } });
      if (!batch) return rejected(operation, "VALIDATION", "Select a valid batch.");

      const adjustment = await prisma.chemicalAdjustment.create({
        data: {
          id: operation.recordId,
          adjustmentDate,
          batchId,
          type: type as (typeof ADJUSTMENT_TYPES)[number],
          quantity: String(quantity),
          reason,
          status: "PENDING",
          requestedById: user.id,
        },
        select: { id: true },
      });
      await recordAudit({
        actorId: user.id,
        actorEmail: user.email,
        action: "chemicals.adjustment.create",
        module: "chemicals",
        entityType: "ChemicalAdjustment",
        entityId: adjustment.id,
        description: `Requested ${type === "POSITIVE" ? "positive" : "negative"} stock adjustment from desktop synchronization`,
        newValue: { type, quantity: String(quantity) },
      });
      return { id: operation.id, status: "applied", record: await readable(user, "ChemicalAdjustment", adjustment.id) };
    }

    if (!hasPermission(user, "chemical.adjustments.approve")) {
      return rejected(operation, "FORBIDDEN", "You are not allowed to decide stock adjustments.");
    }
    const payload = (operation.payload ?? {}) as Record<string, unknown>;
    const decision = text(payload.status).toUpperCase();
    if (decision !== "APPROVED" && decision !== "REJECTED") {
      return rejected(operation, "VALIDATION", "Only approving or rejecting a pending adjustment is supported.");
    }
    const adjustment = await prisma.chemicalAdjustment.findUnique({
      where: { id: operation.recordId },
      include: { batch: { select: { batchNumber: true, chemicalId: true } } },
    });
    if (!adjustment) {
      return { id: operation.id, status: "conflict", record: null, code: "MISSING_RECORD" };
    }
    if (adjustment.status === decision) {
      return { id: operation.id, status: "duplicate", record: await readable(user, "ChemicalAdjustment", adjustment.id) };
    }
    if (adjustment.status !== "PENDING") {
      return rejected(operation, "INVALID_TRANSITION", "This adjustment has already been decided.");
    }
    if (adjustment.requestedById === user.id && !canBypassMakerChecker(user)) {
      return rejected(operation, "SAME_APPROVER", "You cannot decide an adjustment you requested.");
    }
    const decisionNote = optionalText(payload.decisionNote, 1_000);

    try {
      await withSerializable(async (tx) => {
        if (decision === "APPROVED") {
          const { balances, reservations } = await stockSnapshot(tx, [adjustment.batchId]);
          const balance = balances.get(adjustment.batchId) ?? 0;
          const reserved = reservations.get(adjustment.batchId) ?? 0;
          const quantity = Number(adjustment.quantity);
          if (adjustment.type === "NEGATIVE" && quantity > balance - reserved + 1e-9) {
            throw new InsufficientStockError();
          }
          const balanceAfter = adjustment.type === "POSITIVE" ? balance + quantity : balance - quantity;
          await tx.chemicalMovement.create({
            data: {
              id: adjustmentMovementId(adjustment.id),
              type: adjustment.type === "POSITIVE" ? "ADJUSTMENT_POSITIVE" : "ADJUSTMENT_NEGATIVE",
              chemicalId: adjustment.batch.chemicalId,
              batchId: adjustment.batchId,
              quantity: adjustment.quantity,
              balanceAfter: String(balanceAfter),
              sourceType: "adjustment",
              sourceId: adjustment.id,
              note: adjustment.reason,
              createdById: user.id,
            },
          });
        }
        const updated = await tx.chemicalAdjustment.updateMany({
          where: { id: adjustment.id, status: "PENDING" },
          data: {
            status: decision as "APPROVED" | "REJECTED",
            decidedById: user.id,
            decidedAt: new Date(),
            decisionNote: decision === "REJECTED" ? decisionNote : adjustment.decisionNote,
          },
        });
        if (updated.count === 0) throw new Error("Invalid chemical adjustment transition");
      });
    } catch (error) {
      if (error instanceof InsufficientStockError) {
        return rejected(operation, "INSUFFICIENT_STOCK", "There is not enough stock for this adjustment.");
      }
      const deterministic = deterministicWriteFailure(error);
      if (deterministic) return { id: operation.id, status: "rejected", ...deterministic };
      throw error;
    }

    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: decision === "APPROVED" ? "chemicals.adjustment.approve" : "chemicals.adjustment.reject",
      module: "chemicals",
      entityType: "ChemicalAdjustment",
      entityId: adjustment.id,
      description: `${decision === "APPROVED" ? "Approved" : "Rejected"} stock adjustment on batch ${adjustment.batch.batchNumber} from desktop synchronization`,
      oldValue: { status: adjustment.status },
      newValue: { status: decision, type: adjustment.type, quantity: String(adjustment.quantity) },
    });
    return { id: operation.id, status: "applied", record: await readable(user, "ChemicalAdjustment", adjustment.id) };
  } catch (error) {
    const deterministic = deterministicWriteFailure(error);
    if (deterministic) return { id: operation.id, status: "rejected", ...deterministic };
    console.error("[desktop-sync] chemical adjustment operation failed", error);
    return { id: operation.id, status: "retry", error: "The server could not apply this adjustment yet" };
  }
}
