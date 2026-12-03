import type { SessionUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { hasPermission } from "@/lib/rbac";
import { canBypassMakerChecker, hasDepartmentAccess } from "@/lib/hr/access";
import { parseDateInput } from "@/lib/hr/format";
import { ensureFinanceClearance, requireSourceClearance } from "@/lib/finance/clearance";
import { roundMoney } from "@/lib/finance/format";
import {
  InsufficientStockError,
  availableFineAt,
  withSerializable,
} from "@/lib/gold/ledger";
import { purityFraction, roundGrams } from "@/lib/gold/format";
import { serializeRow } from "./models";
import type { DesktopOperation, DesktopOperationResult } from "./protocol";
import { readableSelectFor, resourceDefinition } from "./resources";

const ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;
const SELLER_TYPES = ["INDIVIDUAL", "COMPANY"] as const;
const ID_TYPES = ["NIDA", "PASSPORT", "DRIVER_LICENCE", "TIN", "LICENCE"] as const;
const RISK_RATINGS = ["LOW", "MEDIUM", "HIGH"] as const;
const PAYMENT_METHODS = ["CASH", "BANK_TRANSFER", "MOBILE_MONEY", "CHEQUE"] as const;
type SellerType = (typeof SELLER_TYPES)[number];
type IdType = (typeof ID_TYPES)[number];
type RiskRating = (typeof RISK_RATINGS)[number];
type PaymentMethod = (typeof PAYMENT_METHODS)[number];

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

function paymentMethod(value: unknown): PaymentMethod {
  const raw = text(value).toUpperCase();
  return PAYMENT_METHODS.includes(raw as PaymentMethod) ? (raw as PaymentMethod) : "BANK_TRANSFER";
}

/** Dates arrive as ISO strings or `YYYY-MM-DD` from the desktop form. */
function formDate(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

async function readable(
  user: SessionUser,
  resource: string,
  id: string,
): Promise<Record<string, unknown> | null> {
  const definition = resourceDefinition(resource);
  if (!definition) return null;
  const select = readableSelectFor(user, definition);
  const table = (prisma as unknown as Record<string, { findUnique?: (args: unknown) => Promise<unknown> }>)[
    resource.charAt(0).toLowerCase() + resource.slice(1)
  ];
  if (!table?.findUnique) return null;
  const row = await table.findUnique({ where: { id }, select });
  return row ? serializeRow(resource, row as Record<string, unknown>) : null;
}

// ---------------------------------------------------------------------------
// Seller due diligence
// ---------------------------------------------------------------------------

export async function applyKycOperation(
  user: SessionUser,
  operation: DesktopOperation,
): Promise<DesktopOperationResult> {
  if (!resourceDefinition("SellerKyc")?.write) {
    return rejected(operation, "READ_ONLY_RESOURCE", "Seller records are unavailable.");
  }
  if (!hasDepartmentAccess(user, "gold")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to manage the gold unit.");
  }

  if (operation.type === "CREATE") {
    if (!hasPermission(user, "gold.kyc.create")) {
      return rejected(operation, "FORBIDDEN", "You are not allowed to register sellers.");
    }
    const existing = await prisma.sellerKyc.findUnique({ where: { id: operation.recordId } });
    if (existing) {
      return {
        id: operation.id,
        status: "duplicate",
        record: await readable(user, "SellerKyc", existing.id),
      };
    }

    const payload = (operation.payload ?? {}) as Record<string, unknown>;
    const legalName = text(payload.legalName);
    if (legalName.length < 3 || legalName.length > 160) {
      return rejected(operation, "VALIDATION", "Enter the seller's legal name.");
    }
    const idNumber = text(payload.idNumber);
    if (idNumber.length < 3 || idNumber.length > 60) {
      return rejected(operation, "VALIDATION", "Enter the identification number.");
    }
    const phone = text(payload.phone);
    if (phone.length < 7 || phone.length > 30) {
      return rejected(operation, "VALIDATION", "Enter a valid phone number.");
    }
    const address = text(payload.address);
    if (address.length < 3 || address.length > 240) {
      return rejected(operation, "VALIDATION", "Enter the seller's address.");
    }
    const sellerTypeRaw = text(payload.sellerType) || "INDIVIDUAL";
    const idTypeRaw = text(payload.idType) || "NIDA";
    const riskRaw = text(payload.riskRating) || "MEDIUM";
    const email = optionalText(payload.email, 160);
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      return rejected(operation, "VALIDATION", "Enter a valid email address.");
    }

    const duplicate = await prisma.sellerKyc.findUnique({
      where: {
        idType_idNumber: {
          idType: ID_TYPES.includes(idTypeRaw as IdType) ? (idTypeRaw as IdType) : "NIDA",
          idNumber,
        },
      },
      select: { id: true },
    });
    if (duplicate) {
      return rejected(operation, "VALIDATION", "This seller has already been registered.");
    }

    try {
      const kyc = await prisma.sellerKyc.create({
        data: {
          id: operation.recordId,
          legalName,
          sellerType: SELLER_TYPES.includes(sellerTypeRaw as SellerType)
            ? (sellerTypeRaw as SellerType)
            : "INDIVIDUAL",
          idType: (ID_TYPES.includes(idTypeRaw as IdType) ? idTypeRaw : "NIDA") as IdType,
          idNumber,
          phone,
          email,
          address,
          beneficialOwner: optionalText(payload.beneficialOwner, 160),
          licenceRef: optionalText(payload.licenceRef, 120),
          sourceNotes: optionalText(payload.sourceNotes, 600),
          riskRating: RISK_RATINGS.includes(riskRaw as RiskRating)
            ? (riskRaw as RiskRating)
            : "MEDIUM",
          pepStatus: payload.pepStatus === true,
          sanctionsChecked: payload.sanctionsChecked === true,
          status: "PENDING",
          notes: optionalText(payload.notes, 600),
          createdById: user.id,
        },
        select: { id: true },
      });

      await recordAudit({
        actorId: user.id,
        actorEmail: user.email,
        action: "gold.kyc.create",
        module: "gold",
        entityType: "SellerKyc",
        entityId: kyc.id,
        description: `Seller KYC registered for ${legalName} from desktop synchronization`,
        newValue: { idType: idTypeRaw, riskRating: riskRaw },
      });
      return {
        id: operation.id,
        status: "applied",
        record: await readable(user, "SellerKyc", kyc.id),
      };
    } catch {
      return rejected(operation, "VALIDATION", "This seller has already been registered.");
    }
  }

  // UPDATE: the due-diligence decision.
  if (!hasPermission(user, "gold.kyc.verify")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to review sellers.");
  }
  const payload = (operation.payload ?? {}) as Record<string, unknown>;
  const rawStatus = text(payload.status).toUpperCase();
  if (rawStatus !== "VERIFIED" && rawStatus !== "REJECTED") {
    return rejected(operation, "UNSUPPORTED_UPDATE", "Choose whether to verify or reject the seller.");
  }
  const reviewNote = optionalText(payload.reviewNote, 600);
  if (rawStatus === "REJECTED" && (!reviewNote || reviewNote.length < 3)) {
    return rejected(operation, "VALIDATION", "Give a reason for rejecting the seller.");
  }

  const kyc = await prisma.sellerKyc.findUnique({ where: { id: operation.recordId } });
  if (!kyc) return { id: operation.id, status: "conflict", record: null, code: "MISSING_RECORD" };
  if (kyc.status === "VERIFIED" || kyc.status === "REJECTED") {
    return {
      id: operation.id,
      status: "duplicate",
      record: await readable(user, "SellerKyc", kyc.id),
    };
  }
  if (kyc.createdById === user.id && !canBypassMakerChecker(user)) {
    return rejected(operation, "MAKER_CHECKER", "You cannot review a seller you registered yourself.");
  }

  const updated = await prisma.sellerKyc.updateMany({
    where: { id: kyc.id, status: "PENDING" },
    data: {
      status: rawStatus,
      reviewedById: user.id,
      reviewedAt: new Date(),
      reviewNote,
    },
  });
  if (updated.count === 0) {
    return {
      id: operation.id,
      status: "duplicate",
      record: await readable(user, "SellerKyc", kyc.id),
    };
  }

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: rawStatus === "VERIFIED" ? "gold.kyc.verify" : "gold.kyc.reject",
    module: "gold",
    entityType: "SellerKyc",
    entityId: kyc.id,
    description: `Seller KYC ${rawStatus === "VERIFIED" ? "verified" : "rejected"} for ${kyc.legalName} from desktop synchronization`,
    newValue: { status: rawStatus, reviewNote },
  });
  return {
    id: operation.id,
    status: "applied",
    record: await readable(user, "SellerKyc", kyc.id),
  };
}

// ---------------------------------------------------------------------------
// Purchases and custody
// ---------------------------------------------------------------------------

export async function applyGoldPurchaseOperation(
  user: SessionUser,
  operation: DesktopOperation,
): Promise<DesktopOperationResult> {
  if (!resourceDefinition("GoldPurchase")?.write) {
    return rejected(operation, "READ_ONLY_RESOURCE", "Gold purchases are unavailable.");
  }
  if (!hasDepartmentAccess(user, "gold")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to manage the gold unit.");
  }

  if (operation.type === "CREATE") {
    if (!hasPermission(user, "gold.purchases.create")) {
      return rejected(operation, "FORBIDDEN", "You are not allowed to buy gold.");
    }
    const existing = await prisma.goldPurchase.findUnique({ where: { id: operation.recordId } });
    if (existing) {
      return {
        id: operation.id,
        status: "duplicate",
        record: await readable(user, "GoldPurchase", existing.id),
      };
    }

    const payload = (operation.payload ?? {}) as Record<string, unknown>;
    const purchaseDate = parseDateInput(formDate(payload.purchaseDate));
    if (!purchaseDate) return rejected(operation, "VALIDATION", "Select a valid purchase date.");
    const kycId = text(payload.kycId);
    if (!ID_PATTERN.test(kycId)) return rejected(operation, "VALIDATION", "Select a seller.");
    const kyc = await prisma.sellerKyc.findUnique({ where: { id: kycId } });
    if (!kyc) return rejected(operation, "VALIDATION", "Select a seller.");
    if (kyc.status !== "VERIFIED") {
      return rejected(operation, "VALIDATION", "The seller's due diligence must be verified first.");
    }
    const grossWeight = toNumber(payload.grossWeight);
    if (grossWeight === null || grossWeight <= 0 || grossWeight > 1_000_000) {
      return rejected(operation, "VALIDATION", "Enter a gross weight greater than zero.");
    }
    const purityPercent = toNumber(payload.purity);
    if (purityPercent === null || purityPercent < 1 || purityPercent > 100) {
      return rejected(operation, "VALIDATION", "Enter a purity between 1% and 100%.");
    }
    const unitPriceTzs = toNumber(payload.unitPriceTzs);
    if (unitPriceTzs === null || unitPriceTzs <= 0 || unitPriceTzs > 1_000_000_000) {
      return rejected(operation, "VALIDATION", "Enter a price per fine gram.");
    }
    const deductions = toNumber(payload.deductions) ?? 0;
    if (deductions < 0) return rejected(operation, "VALIDATION", "Enter a valid deduction.");

    const purity = purityFraction(purityPercent);
    const fineWeight = roundGrams(grossWeight * purity);
    const grossValue = roundMoney(fineWeight * unitPriceTzs);
    if (deductions > grossValue) {
      return rejected(operation, "VALIDATION", "The deductions cannot exceed the value of the gold.");
    }
    const netPayable = roundMoney(grossValue - deductions);

    const purchase = await withSerializable(async (tx) => {
      const created = await tx.goldPurchase.create({
        data: {
          id: operation.recordId,
          purchaseDate,
          kycId: kyc.id,
          grossWeight: String(roundGrams(grossWeight)),
          purity: String(purity),
          fineWeight: String(fineWeight),
          unitPriceTzs: String(roundMoney(unitPriceTzs)),
          grossValue: String(grossValue),
          deductions: String(roundMoney(deductions)),
          netPayable: String(netPayable),
          paymentMethod: paymentMethod(payload.paymentMethod),
          paymentReference: optionalText(payload.paymentReference, 120),
          status: "SUBMITTED",
          notes: optionalText(payload.notes, 600),
          createdById: user.id,
        },
        select: { id: true },
      });
      await ensureFinanceClearance(tx, {
        id: `fc-${created.id}`,
        sourceType: "gold_purchase",
        sourceId: created.id,
        departmentCode: "GOLD",
        description: `Gold purchase from ${kyc.legalName}`,
        amount: netPayable,
        requestedById: user.id,
      });
      return created;
    });

    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: "gold.purchase.create",
      module: "gold",
      entityType: "GoldPurchase",
      entityId: purchase.id,
      description: `Gold purchase from ${kyc.legalName} from desktop synchronization: ${fineWeight} g fine`,
      newValue: { grossWeight: String(grossWeight), purity: String(purity), netPayable: String(netPayable) },
    });
    return {
      id: operation.id,
      status: "applied",
      record: await readable(user, "GoldPurchase", purchase.id),
    };
  }

  // UPDATE: taking a cleared purchase into custody.
  if (!hasPermission(user, "gold.purchases.receive")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to take gold into custody.");
  }
  const payload = (operation.payload ?? {}) as Record<string, unknown>;
  if (text(payload.status).toUpperCase() !== "RECEIVED") {
    return rejected(operation, "UNSUPPORTED_UPDATE", "Only taking a purchase into custody is supported.");
  }
  const locationId = text(payload.locationId);
  if (!ID_PATTERN.test(locationId)) return rejected(operation, "VALIDATION", "Select a custody location.");
  const purchase = await prisma.goldPurchase.findUnique({
    where: { id: operation.recordId },
    include: { kyc: { select: { legalName: true } } },
  });
  if (!purchase) return { id: operation.id, status: "conflict", record: null, code: "MISSING_RECORD" };
  if (purchase.status === "RECEIVED") {
    return {
      id: operation.id,
      status: "duplicate",
      record: await readable(user, "GoldPurchase", purchase.id),
    };
  }
  if (purchase.status !== "APPROVED") {
    return rejected(operation, "NOT_APPROVED", "The purchase must be approved and cleared first.");
  }
  const location = await prisma.location.findUnique({ where: { id: locationId } });
  if (!location) return rejected(operation, "VALIDATION", "Select a custody location.");

  try {
    await withSerializable(async (tx) => {
      const current = await tx.goldPurchase.findUnique({
        where: { id: purchase.id },
        select: { status: true },
      });
      if (
        current?.status !== "APPROVED" ||
        !(await requireSourceClearance(tx, "gold_purchase", purchase.id))
      ) {
        throw new Error("CLEARANCE_REQUIRED");
      }
      const lot = await tx.goldLot.create({
        data: {
          purchaseId: purchase.id,
          locationId: location.id,
          grossWeight: purchase.grossWeight,
          fineWeight: purchase.fineWeight,
          purity: purchase.purity,
          receivedAt: new Date(),
        },
        select: { id: true },
      });
      await tx.goldMovement.create({
        data: {
          movedAt: new Date(),
          type: "RECEIPT",
          locationId: location.id,
          lotId: lot.id,
          purchaseId: purchase.id,
          grossWeight: purchase.grossWeight,
          fineWeight: purchase.fineWeight,
          purity: purchase.purity,
          note: `Custody receipt from ${purchase.kyc.legalName}`,
          createdById: user.id,
        },
      });
      const updated = await tx.goldPurchase.updateMany({
        where: { id: purchase.id, status: "APPROVED" },
        data: {
          status: "RECEIVED",
          custodyLocationId: location.id,
          receivedById: user.id,
          receivedAt: new Date(),
          custodyNote: optionalText(payload.custodyNote, 600),
        },
      });
      if (updated.count === 0) throw new Error("ALREADY_RECEIVED");
    });
  } catch (error) {
    if (error instanceof Error && error.message === "CLEARANCE_REQUIRED") {
      return rejected(operation, "CLEARANCE_REQUIRED", "The purchase must be approved and cleared first.");
    }
    return {
      id: operation.id,
      status: "duplicate",
      record: await readable(user, "GoldPurchase", purchase.id),
    };
  }

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "gold.purchase.receive",
    module: "gold",
    entityType: "GoldPurchase",
    entityId: purchase.id,
    description: `Gold received into custody at ${location.name} from desktop synchronization: ${purchase.fineWeight} g fine`,
    newValue: { status: "RECEIVED", location: location.code },
  });
  return {
    id: operation.id,
    status: "applied",
    record: await readable(user, "GoldPurchase", purchase.id),
  };
}

// ---------------------------------------------------------------------------
// Transfers
// ---------------------------------------------------------------------------

export async function applyGoldTransferOperation(
  user: SessionUser,
  operation: DesktopOperation,
): Promise<DesktopOperationResult> {
  if (!resourceDefinition("GoldTransfer")?.write) {
    return rejected(operation, "READ_ONLY_RESOURCE", "Gold transfers are unavailable.");
  }
  if (!hasDepartmentAccess(user, "gold")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to manage the gold unit.");
  }

  if (operation.type === "CREATE") {
    if (!hasPermission(user, "gold.transfers.create")) {
      return rejected(operation, "FORBIDDEN", "You are not allowed to dispatch gold transfers.");
    }
    const existing = await prisma.goldTransfer.findUnique({ where: { id: operation.recordId } });
    if (existing) {
      return {
        id: operation.id,
        status: "duplicate",
        record: await readable(user, "GoldTransfer", existing.id),
      };
    }

    const payload = (operation.payload ?? {}) as Record<string, unknown>;
    const transferDate = parseDateInput(formDate(payload.transferDate));
    if (!transferDate) return rejected(operation, "VALIDATION", "Select a valid transfer date.");
    const fromLocationId = text(payload.fromLocationId);
    const toLocationId = text(payload.toLocationId);
    if (!ID_PATTERN.test(fromLocationId) || !ID_PATTERN.test(toLocationId)) {
      return rejected(operation, "VALIDATION", "Select both locations.");
    }
    if (fromLocationId === toLocationId) {
      return rejected(operation, "VALIDATION", "Choose a different destination.");
    }
    const locations = await prisma.location.findMany({
      where: { id: { in: [fromLocationId, toLocationId] } },
      select: { id: true, name: true },
    });
    if (locations.length !== 2) return rejected(operation, "VALIDATION", "Select both locations.");

    const grossWeight = toNumber(payload.grossWeight);
    if (grossWeight === null || grossWeight <= 0 || grossWeight > 1_000_000) {
      return rejected(operation, "VALIDATION", "Enter a gross weight greater than zero.");
    }
    const purityPercent = toNumber(payload.purity);
    if (purityPercent === null || purityPercent < 1 || purityPercent > 100) {
      return rejected(operation, "VALIDATION", "Enter a purity between 1% and 100%.");
    }
    const purity = purityFraction(purityPercent);
    const fineWeight = roundGrams(grossWeight * purity);

    let transferId: string;
    try {
      transferId = await withSerializable(async (tx) => {
        await tx.location.update({ where: { id: fromLocationId }, data: { updatedAt: new Date() } });
        const available = await availableFineAt(tx, fromLocationId);
        if (available + 0.00001 < fineWeight) throw new InsufficientStockError();

        const transfer = await tx.goldTransfer.create({
          data: {
            id: operation.recordId,
            transferDate,
            fromLocationId,
            toLocationId,
            grossWeight: String(roundGrams(grossWeight)),
            purity: String(purity),
            fineWeight: String(fineWeight),
            status: "IN_TRANSIT",
            notes: optionalText(payload.notes, 600),
            createdById: user.id,
          },
          select: { id: true },
        });
        await tx.goldMovement.create({
          data: {
            movedAt: transferDate,
            type: "TRANSFER_OUT",
            locationId: fromLocationId,
            transferId: transfer.id,
            grossWeight: String(roundGrams(grossWeight)),
            fineWeight: String(fineWeight),
            purity: String(purity),
            note: "Transfer dispatched",
            createdById: user.id,
          },
        });
        return transfer.id;
      });
    } catch (error) {
      if (error instanceof InsufficientStockError) {
        return rejected(operation, "VALIDATION", "There is not enough gold at that location.");
      }
      return rejected(operation, "CONCURRENCY", "The transfer could not be recorded. Try again.");
    }

    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: "gold.transfer.create",
      module: "gold",
      entityType: "GoldTransfer",
      entityId: transferId,
      description: `Gold transfer dispatched from desktop synchronization: ${fineWeight} g fine`,
      newValue: { from: fromLocationId, to: toLocationId },
    });
    return {
      id: operation.id,
      status: "applied",
      record: await readable(user, "GoldTransfer", transferId),
    };
  }

  // UPDATE: receiving a dispatched transfer.
  if (!hasPermission(user, "gold.transfers.receive")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to receive gold transfers.");
  }
  const payload = (operation.payload ?? {}) as Record<string, unknown>;
  if (text(payload.status).toUpperCase() !== "RECEIVED") {
    return rejected(operation, "UNSUPPORTED_UPDATE", "Only receiving a transfer is supported.");
  }
  const transfer = await prisma.goldTransfer.findUnique({ where: { id: operation.recordId } });
  if (!transfer) return { id: operation.id, status: "conflict", record: null, code: "MISSING_RECORD" };
  if (transfer.status === "RECEIVED") {
    return {
      id: operation.id,
      status: "duplicate",
      record: await readable(user, "GoldTransfer", transfer.id),
    };
  }
  if (transfer.status !== "IN_TRANSIT") {
    return rejected(operation, "INVALID_TRANSITION", "The transfer is not in transit.");
  }
  if (transfer.createdById === user.id && !canBypassMakerChecker(user)) {
    return rejected(operation, "MAKER_CHECKER", "You cannot receive a transfer you dispatched yourself.");
  }

  const outcome = await withSerializable(async (tx) => {
    const current = await tx.goldTransfer.findUnique({ where: { id: transfer.id } });
    if (!current || current.status !== "IN_TRANSIT") return "invalid" as const;
    if (current.createdById === user.id && !canBypassMakerChecker(user)) return "self" as const;
    const updated = await tx.goldTransfer.updateMany({
      where: { id: current.id, status: "IN_TRANSIT" },
      data: {
        status: "RECEIVED",
        receivedById: user.id,
        receivedAt: new Date(),
        receiveNote: optionalText(payload.receiveNote, 600),
      },
    });
    if (updated.count === 0) return "invalid" as const;
    await tx.goldMovement.create({
      data: {
        movedAt: new Date(),
        type: "TRANSFER_IN",
        locationId: current.toLocationId,
        transferId: current.id,
        grossWeight: current.grossWeight,
        fineWeight: current.fineWeight,
        purity: current.purity,
        note: "Transfer received",
        createdById: user.id,
      },
    });
    return "received" as const;
  });
  if (outcome === "self") {
    return rejected(operation, "MAKER_CHECKER", "You cannot receive a transfer you dispatched yourself.");
  }
  if (outcome === "invalid") {
    return {
      id: operation.id,
      status: "duplicate",
      record: await readable(user, "GoldTransfer", transfer.id),
    };
  }

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "gold.transfer.receive",
    module: "gold",
    entityType: "GoldTransfer",
    entityId: transfer.id,
    description: `Gold transfer received from desktop synchronization: ${transfer.fineWeight} g fine`,
    newValue: { status: "RECEIVED" },
  });
  return {
    id: operation.id,
    status: "applied",
    record: await readable(user, "GoldTransfer", transfer.id),
  };
}

// ---------------------------------------------------------------------------
// Sales
// ---------------------------------------------------------------------------

export async function applyGoldSaleOperation(
  user: SessionUser,
  operation: DesktopOperation,
): Promise<DesktopOperationResult> {
  if (!resourceDefinition("GoldSale")?.write) {
    return rejected(operation, "READ_ONLY_RESOURCE", "Gold sales are unavailable.");
  }
  if (!hasDepartmentAccess(user, "gold")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to manage the gold unit.");
  }
  if (operation.type !== "CREATE") {
    return rejected(operation, "UNSUPPORTED_UPDATE", "A gold sale is approved through Finance clearance.");
  }
  if (!hasPermission(user, "gold.sales.create")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to sell gold.");
  }
  const existing = await prisma.goldSale.findUnique({ where: { id: operation.recordId } });
  if (existing) {
    return {
      id: operation.id,
      status: "duplicate",
      record: await readable(user, "GoldSale", existing.id),
    };
  }

  const payload = (operation.payload ?? {}) as Record<string, unknown>;
  const saleDate = parseDateInput(formDate(payload.saleDate));
  if (!saleDate) return rejected(operation, "VALIDATION", "Select a valid sale date.");
  const buyerName = text(payload.buyerName);
  if (buyerName.length < 2 || buyerName.length > 160) {
    return rejected(operation, "VALIDATION", "Enter the buyer's name.");
  }
  const locationId = text(payload.locationId);
  if (!ID_PATTERN.test(locationId)) return rejected(operation, "VALIDATION", "Select a location.");
  const location = await prisma.location.findUnique({ where: { id: locationId } });
  if (!location) return rejected(operation, "VALIDATION", "Select a location.");
  const grossWeight = toNumber(payload.grossWeight);
  if (grossWeight === null || grossWeight <= 0 || grossWeight > 1_000_000) {
    return rejected(operation, "VALIDATION", "Enter a gross weight greater than zero.");
  }
  const purityPercent = toNumber(payload.purity);
  if (purityPercent === null || purityPercent < 1 || purityPercent > 100) {
    return rejected(operation, "VALIDATION", "Enter a purity between 1% and 100%.");
  }
  const unitPriceTzs = toNumber(payload.unitPriceTzs);
  if (unitPriceTzs === null || unitPriceTzs <= 0 || unitPriceTzs > 1_000_000_000) {
    return rejected(operation, "VALIDATION", "Enter a price per fine gram.");
  }
  const purity = purityFraction(purityPercent);
  const fineWeight = roundGrams(grossWeight * purity);
  const totalTzs = roundMoney(fineWeight * unitPriceTzs);

  try {
    const sale = await withSerializable(async (tx) => {
      await tx.location.update({ where: { id: locationId }, data: { updatedAt: new Date() } });
      const available = await availableFineAt(tx, locationId);
      if (available + 0.00001 < fineWeight) throw new InsufficientStockError();
      const created = await tx.goldSale.create({
        data: {
          id: operation.recordId,
          saleDate,
          buyerName,
          buyerContact: optionalText(payload.buyerContact, 120),
          locationId,
          grossWeight: String(roundGrams(grossWeight)),
          purity: String(purity),
          fineWeight: String(fineWeight),
          unitPriceTzs: String(roundMoney(unitPriceTzs)),
          totalTzs: String(totalTzs),
          paymentMethod: paymentMethod(payload.paymentMethod),
          paymentReference: optionalText(payload.paymentReference, 120),
          status: "SUBMITTED",
          notes: optionalText(payload.notes, 600),
          createdById: user.id,
        },
        select: { id: true },
      });
      await ensureFinanceClearance(tx, {
        id: `fc-${created.id}`,
        sourceType: "gold_sale",
        sourceId: created.id,
        departmentCode: "GOLD",
        description: `Gold sale to ${buyerName}`,
        amount: totalTzs,
        requestedById: user.id,
      });
      return created;
    });

    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: "gold.sale.create",
      module: "gold",
      entityType: "GoldSale",
      entityId: sale.id,
      description: `Gold sale to ${buyerName} from desktop synchronization: ${fineWeight} g fine for ${totalTzs} TSh`,
      newValue: { grossWeight: String(grossWeight), purity: String(purity), totalTzs: String(totalTzs) },
    });
    return {
      id: operation.id,
      status: "applied",
      record: await readable(user, "GoldSale", sale.id),
    };
  } catch (error) {
    if (error instanceof InsufficientStockError) {
      return rejected(operation, "VALIDATION", "There is not enough gold at that location.");
    }
    return rejected(operation, "CONCURRENCY", "The sale could not be recorded. Try again.");
  }
}
