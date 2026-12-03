import { randomUUID } from "node:crypto";
import type {
  DesktopGoldPurchaseInput,
  DesktopGoldSaleInput,
  DesktopGoldTransferInput,
  DesktopKycDecisionInput,
  DesktopKycInput,
  DesktopPurchaseCustodyInput,
  DesktopTransferReceiveInput,
} from "./types.js";
import { clearanceId, round2, roundGrams } from "./write-shared.js";

/**
 * Offline gold-dealing writes. These mirror the validation and arithmetic in
 * `/gold/actions.ts`; the server re-applies the same rules (and its permission,
 * clearance, stock and maker-checker checks) when the outbox uploads.
 */
export class GoldWriteError extends Error {
  readonly fieldErrors: Record<string, string[]>;

  constructor(message: string, fieldErrors: Record<string, string[]> = {}) {
    super(message);
    this.name = "GoldWriteError";
    this.fieldErrors = fieldErrors;
  }
}

const SELLER_TYPES = ["INDIVIDUAL", "COMPANY"] as const;
const ID_TYPES = ["NIDA", "PASSPORT", "DRIVER_LICENCE", "TIN", "LICENCE"] as const;
const RISK_RATINGS = ["LOW", "MEDIUM", "HIGH"] as const;
const PAYMENT_METHODS = ["CASH", "BANK_TRANSFER", "MOBILE_MONEY", "CHEQUE"] as const;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function text(value: unknown, field: string, max: number): string {
  if (typeof value !== "string") throw new GoldWriteError(`${field} must be text`);
  const trimmed = value.trim();
  if (trimmed.length > max) throw new GoldWriteError(`${field} is too long`);
  return trimmed;
}

function optionalText(value: unknown, field: string, max: number): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = text(value, field, max);
  return trimmed.length > 0 ? trimmed : null;
}

function isDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00.000Z`));
}

function dateText(value: unknown, field: string): string {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!isDate(raw)) throw new GoldWriteError(`${field} must be a valid date`);
  return raw;
}

function optionalDate(value: unknown, field: string): string | null {
  if (value === undefined || value === null || value === "") return null;
  return dateText(value, field);
}

function id(value: unknown, field: string): string {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(raw)) {
    throw new GoldWriteError(`Select a valid ${field}.`, { [field]: [`Select a valid ${field}.`] });
  }
  return raw;
}

function number(value: unknown, field: string, max: number): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0 || parsed > max) {
    throw new GoldWriteError(`Enter a valid ${field}.`, {
      [field]: ["Enter a value greater than zero."],
    });
  }
  return parsed;
}

/** Percent purity (99.5) to the fraction the ledger stores (0.995). */
export function purityFraction(percent: number): number {
  return Math.round(percent * 1_000) / 100_000;
}

/** The purity field is a percentage between 1% and 100%, as on the website. */
function purityPercent(value: unknown, field: string): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed) || parsed < 1 || parsed > 100) {
    throw new GoldWriteError("Please correct the highlighted fields.", {
      [field]: ["Enter a purity between 1% and 100%."],
    });
  }
  return purityFraction(parsed);
}

type PaymentMethod = (typeof PAYMENT_METHODS)[number];

function paymentMethod(value: unknown): PaymentMethod {
  const raw = typeof value === "string" ? value.trim().toUpperCase() : "";
  return PAYMENT_METHODS.includes(raw as PaymentMethod) ? (raw as PaymentMethod) : "BANK_TRANSFER";
}

export function parseKycInput(input: unknown): DesktopKycInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new GoldWriteError("Invalid seller payload");
  }
  const raw = input as Record<string, unknown>;
  const fieldErrors: Record<string, string[]> = {};

  const legalName = text(raw.legalName, "legalName", 160);
  if (legalName.length < 3) fieldErrors.legalName = ["Enter the seller's legal name."];
  const idNumber = text(raw.idNumber, "idNumber", 60);
  if (idNumber.length < 3) fieldErrors.idNumber = ["Enter the identification number."];
  const phone = text(raw.phone, "phone", 30);
  if (phone.length < 7) fieldErrors.phone = ["Enter a valid phone number."];
  const address = text(raw.address, "address", 240);
  if (address.length < 3) fieldErrors.address = ["Enter the seller's address."];
  const email = optionalText(raw.email, "email", 160);
  if (email && !EMAIL.test(email)) fieldErrors.email = ["Enter a valid email address."];

  if (Object.keys(fieldErrors).length > 0) {
    throw new GoldWriteError("Please correct the highlighted fields.", fieldErrors);
  }

  const sellerTypeRaw = optionalText(raw.sellerType, "sellerType", 20) ?? "INDIVIDUAL";
  const idTypeRaw = optionalText(raw.idType, "idType", 20) ?? "NIDA";
  const riskRaw = optionalText(raw.riskRating, "riskRating", 10) ?? "MEDIUM";

  return {
    legalName,
    sellerType: SELLER_TYPES.includes(sellerTypeRaw as (typeof SELLER_TYPES)[number])
      ? (sellerTypeRaw as (typeof SELLER_TYPES)[number])
      : "INDIVIDUAL",
    idType: ID_TYPES.includes(idTypeRaw as (typeof ID_TYPES)[number])
      ? (idTypeRaw as (typeof ID_TYPES)[number])
      : "NIDA",
    idNumber,
    phone,
    email,
    address,
    beneficialOwner: optionalText(raw.beneficialOwner, "beneficialOwner", 160),
    licenceRef: optionalText(raw.licenceRef, "licenceRef", 120),
    sourceNotes: optionalText(raw.sourceNotes, "sourceNotes", 600),
    riskRating: RISK_RATINGS.includes(riskRaw as (typeof RISK_RATINGS)[number])
      ? (riskRaw as (typeof RISK_RATINGS)[number])
      : "MEDIUM",
    pepStatus: raw.pepStatus === true,
    sanctionsChecked: raw.sanctionsChecked === true,
    notes: optionalText(raw.notes, "notes", 600),
  };
}

export function kycRowFromInput(
  input: DesktopKycInput,
  options: { createdById: string },
): Record<string, unknown> {
  return {
    id: randomUUID(),
    legalName: input.legalName,
    sellerType: input.sellerType,
    idType: input.idType,
    idNumber: input.idNumber,
    phone: input.phone,
    email: input.email,
    address: input.address,
    beneficialOwner: input.beneficialOwner,
    licenceRef: input.licenceRef,
    sourceNotes: input.sourceNotes,
    riskRating: input.riskRating,
    pepStatus: input.pepStatus,
    sanctionsChecked: input.sanctionsChecked,
    status: "PENDING",
    notes: input.notes,
    createdById: options.createdById,
    reviewedById: null,
    reviewedAt: null,
    reviewNote: null,
  };
}

/** The same identification document cannot be registered twice. */
export function assertNotDuplicateKyc(
  rows: Array<Record<string, unknown>>,
  input: { idType: string; idNumber: string },
): void {
  const duplicate = rows.some(
    (row) =>
      String(row.idType ?? "") === input.idType &&
      String(row.idNumber ?? "").trim().toLowerCase() === input.idNumber.trim().toLowerCase(),
  );
  if (duplicate) {
    throw new GoldWriteError("This seller has already been registered.", {
      idNumber: ["This seller has already been registered."],
    });
  }
}

export function parseKycDecisionInput(input: unknown): DesktopKycDecisionInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new GoldWriteError("Invalid seller review payload");
  }
  const raw = input as Record<string, unknown>;
  const decision = text(raw.decision, "decision", 16);
  if (decision !== "verify" && decision !== "reject") {
    throw new GoldWriteError("Choose whether to verify or reject the seller.");
  }
  const note = typeof raw.note === "string" ? raw.note.trim() : "";
  if (note.length > 600) throw new GoldWriteError("The review note is too long");
  if (decision === "reject" && note.length < 3) {
    throw new GoldWriteError("Please correct the highlighted fields.", {
      reviewNote: ["Give a reason for rejecting the seller."],
    });
  }
  return { id: id(raw.id, "seller"), decision, note: note.length > 0 ? note : null };
}

export function kycDecisionPatch(options: {
  decision: "verify" | "reject";
  note: string | null;
  userId: string;
  reviewedAt?: string;
}): Record<string, unknown> {
  return {
    status: options.decision === "verify" ? "VERIFIED" : "REJECTED",
    reviewedById: options.userId,
    reviewedAt: options.reviewedAt ?? new Date().toISOString(),
    reviewNote: options.note,
  };
}

export function parseGoldPurchaseInput(input: unknown): DesktopGoldPurchaseInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new GoldWriteError("Invalid purchase payload");
  }
  const raw = input as Record<string, unknown>;
  const purchaseDate = dateText(raw.purchaseDate, "purchaseDate");
  const kycId = id(raw.kycId, "seller");
  const grossWeight = number(raw.grossWeight, "grossWeight", 1_000_000);
  const purity = purityPercent(raw.purity, "purity");
  const unitPriceTzs = number(raw.unitPriceTzs, "unitPriceTzs", 1_000_000_000);
  const deductionsRaw = raw.deductions === undefined || raw.deductions === null || raw.deductions === ""
    ? 0
    : Number(raw.deductions);
  if (!Number.isFinite(deductionsRaw) || deductionsRaw < 0 || deductionsRaw > 1_000_000_000) {
    throw new GoldWriteError("Please correct the highlighted fields.", {
      deductions: ["Enter a valid deduction."],
    });
  }
  return {
    purchaseDate,
    kycId,
    grossWeight: roundGrams(grossWeight),
    purity,
    unitPriceTzs: round2(unitPriceTzs),
    deductions: round2(deductionsRaw),
    paymentMethod: paymentMethod(raw.paymentMethod),
    paymentReference: optionalText(raw.paymentReference, "paymentReference", 120),
    notes: optionalText(raw.notes, "notes", 600),
  };
}

/**
 * The purchase submitted for approval and the Finance clearance that must be
 * cleared before the gold can be taken into custody.
 */
export function goldPurchaseRowsFromInput(
  input: DesktopGoldPurchaseInput,
  options: { createdById: string; sellerName: string },
): { purchase: Record<string, unknown>; clearance: Record<string, unknown>; grossValue: number } {
  const purchaseId = randomUUID();
  const fineWeight = roundGrams(input.grossWeight * input.purity);
  const grossValue = round2(fineWeight * input.unitPriceTzs);
  if (input.deductions > grossValue) {
    throw new GoldWriteError("Please correct the highlighted fields.", {
      deductions: ["The deductions cannot exceed the value of the gold."],
    });
  }
  const netPayable = round2(grossValue - input.deductions);
  return {
    purchase: {
      id: purchaseId,
      purchaseDate: `${input.purchaseDate}T00:00:00.000Z`,
      kycId: input.kycId,
      grossWeight: String(input.grossWeight),
      purity: String(input.purity),
      fineWeight: String(fineWeight),
      unitPriceTzs: String(input.unitPriceTzs),
      grossValue: String(grossValue),
      deductions: String(input.deductions),
      netPayable: String(netPayable),
      paymentMethod: input.paymentMethod,
      paymentReference: input.paymentReference,
      status: "SUBMITTED",
      notes: input.notes,
      createdById: options.createdById,
      approvedById: null,
      approvedAt: null,
      rejectionNote: null,
      custodyLocationId: null,
      receivedById: null,
      receivedAt: null,
      custodyNote: null,
    },
    clearance: {
      id: clearanceId(purchaseId),
      sourceType: "gold_purchase",
      sourceId: purchaseId,
      departmentCode: "GOLD",
      description: `Gold purchase from ${options.sellerName}`,
      amount: String(netPayable),
      status: "PENDING",
      requestedById: options.createdById,
      requestedAt: new Date().toISOString(),
      decidedById: null,
      decidedAt: null,
      decisionNote: null,
    },
    grossValue,
  };
}

export function parsePurchaseCustodyInput(input: unknown): DesktopPurchaseCustodyInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new GoldWriteError("Invalid custody payload");
  }
  const raw = input as Record<string, unknown>;
  return {
    purchaseId: id(raw.purchaseId, "purchase"),
    locationId: id(raw.locationId, "location"),
    custodyNote: optionalText(raw.custodyNote, "custodyNote", 600),
  };
}

/** Taking a cleared purchase into custody creates the lot and its receipt. */
export function purchaseCustodyRows(
  purchase: Record<string, unknown>,
  options: { locationId: string; userId: string; sellerName: string; at?: string },
): {
  patch: Record<string, unknown>;
  lot: Record<string, unknown>;
  movement: Record<string, unknown>;
} {
  const at = options.at ?? new Date().toISOString();
  const lotId = randomUUID();
  return {
    patch: {
      status: "RECEIVED",
      custodyLocationId: options.locationId,
      receivedById: options.userId,
      receivedAt: at,
    },
    lot: {
      id: lotId,
      purchaseId: String(purchase.id),
      locationId: options.locationId,
      grossWeight: String(purchase.grossWeight ?? "0"),
      fineWeight: String(purchase.fineWeight ?? "0"),
      purity: String(purchase.purity ?? "0"),
      receivedAt: at,
      status: "AVAILABLE",
    },
    movement: {
      id: randomUUID(),
      movedAt: at,
      type: "RECEIPT",
      locationId: options.locationId,
      lotId,
      purchaseId: String(purchase.id),
      grossWeight: String(purchase.grossWeight ?? "0"),
      fineWeight: String(purchase.fineWeight ?? "0"),
      purity: String(purchase.purity ?? "0"),
      note: `Custody receipt from ${options.sellerName}`,
      createdById: options.userId,
    },
  };
}

export function parseGoldTransferInput(input: unknown): DesktopGoldTransferInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new GoldWriteError("Invalid transfer payload");
  }
  const raw = input as Record<string, unknown>;
  const transferDate = dateText(raw.transferDate, "transferDate");
  const fromLocationId = id(raw.fromLocationId, "fromLocation");
  const toLocationId = id(raw.toLocationId, "toLocation");
  if (fromLocationId === toLocationId) {
    throw new GoldWriteError("Please correct the highlighted fields.", {
      toLocationId: ["Choose a different destination."],
    });
  }
  const grossWeight = number(raw.grossWeight, "grossWeight", 1_000_000);
  return {
    transferDate,
    fromLocationId,
    toLocationId,
    grossWeight: roundGrams(grossWeight),
    purity: purityPercent(raw.purity, "purity"),
    notes: optionalText(raw.notes, "notes", 600),
  };
}

/** The dispatched transfer and the movement that takes the gold out. */
export function goldTransferRowsFromInput(
  input: DesktopGoldTransferInput,
  options: { createdById: string },
): { transfer: Record<string, unknown>; movement: Record<string, unknown> } {
  const transferId = randomUUID();
  const fineWeight = roundGrams(input.grossWeight * input.purity);
  return {
    transfer: {
      id: transferId,
      transferDate: `${input.transferDate}T00:00:00.000Z`,
      fromLocationId: input.fromLocationId,
      toLocationId: input.toLocationId,
      grossWeight: String(input.grossWeight),
      purity: String(input.purity),
      fineWeight: String(fineWeight),
      status: "IN_TRANSIT",
      notes: input.notes,
      createdById: options.createdById,
      receivedById: null,
      receivedAt: null,
      receiveNote: null,
    },
    movement: {
      id: randomUUID(),
      movedAt: `${input.transferDate}T00:00:00.000Z`,
      type: "TRANSFER_OUT",
      locationId: input.fromLocationId,
      transferId,
      grossWeight: String(input.grossWeight),
      fineWeight: String(fineWeight),
      purity: String(input.purity),
      note: "Transfer dispatched",
      createdById: options.createdById,
    },
  };
}

export function parseTransferReceiveInput(input: unknown): DesktopTransferReceiveInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new GoldWriteError("Invalid transfer receipt payload");
  }
  const raw = input as Record<string, unknown>;
  return {
    id: id(raw.id, "transfer"),
    receiveNote: optionalText(raw.receiveNote, "receiveNote", 600),
  };
}

export function transferReceiveRows(
  transfer: Record<string, unknown>,
  options: { userId: string; at?: string },
): { patch: Record<string, unknown>; movement: Record<string, unknown> } {
  const at = options.at ?? new Date().toISOString();
  return {
    patch: {
      status: "RECEIVED",
      receivedById: options.userId,
      receivedAt: at,
    },
    movement: {
      id: randomUUID(),
      movedAt: at,
      type: "TRANSFER_IN",
      locationId: String(transfer.toLocationId ?? ""),
      transferId: String(transfer.id ?? ""),
      grossWeight: String(transfer.grossWeight ?? "0"),
      fineWeight: String(transfer.fineWeight ?? "0"),
      purity: String(transfer.purity ?? "0"),
      note: "Transfer received",
      createdById: options.userId,
    },
  };
}

const MOVEMENT_SIGN: Record<string, 1 | -1> = {
  RECEIPT: 1,
  TRANSFER_IN: 1,
  SALE: -1,
  TRANSFER_OUT: -1,
};

/** Fine-gram balance per location from the mirrored movement ledger. */
export function goldBalanceFromMovements(
  movements: Array<Record<string, unknown>>,
): Map<string, number> {
  const balances = new Map<string, number>();
  for (const movement of movements) {
    const locationId = String(movement.locationId ?? "");
    if (!locationId) continue;
    const sign = MOVEMENT_SIGN[String(movement.type ?? "")] ?? 0;
    balances.set(
      locationId,
      roundGrams((balances.get(locationId) ?? 0) + sign * Number(movement.fineWeight ?? 0)),
    );
  }
  return balances;
}

/** Balance minus fine weight reserved by submitted sales at that location. */
export function availableFineAt(
  movements: Array<Record<string, unknown>>,
  sales: Array<Record<string, unknown>>,
  locationId: string,
): number {
  const balance = goldBalanceFromMovements(movements).get(locationId) ?? 0;
  const reserved = sales
    .filter((sale) => String(sale.locationId ?? "") === locationId && sale.status === "SUBMITTED")
    .reduce((sum, sale) => sum + Number(sale.fineWeight ?? 0), 0);
  return roundGrams(balance - reserved);
}

export function parseGoldSaleInput(input: unknown): DesktopGoldSaleInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new GoldWriteError("Invalid sale payload");
  }
  const raw = input as Record<string, unknown>;
  const fieldErrors: Record<string, string[]> = {};
  const saleDate = dateText(raw.saleDate, "saleDate");
  const buyerName = text(raw.buyerName, "buyerName", 160);
  if (buyerName.length < 2) fieldErrors.buyerName = ["Enter the buyer's name."];
  if (Object.keys(fieldErrors).length > 0) {
    throw new GoldWriteError("Please correct the highlighted fields.", fieldErrors);
  }
  return {
    saleDate,
    buyerName,
    buyerContact: optionalText(raw.buyerContact, "buyerContact", 120),
    locationId: id(raw.locationId, "location"),
    grossWeight: roundGrams(number(raw.grossWeight, "grossWeight", 1_000_000)),
    purity: purityPercent(raw.purity, "purity"),
    unitPriceTzs: round2(number(raw.unitPriceTzs, "unitPriceTzs", 1_000_000_000)),
    paymentMethod: paymentMethod(raw.paymentMethod),
    paymentReference: optionalText(raw.paymentReference, "paymentReference", 120),
    notes: optionalText(raw.notes, "notes", 600),
  };
}

/** The sale submitted for approval and the clearance that must be cleared. */
export function goldSaleRowsFromInput(
  input: DesktopGoldSaleInput,
  options: { createdById: string },
): { sale: Record<string, unknown>; clearance: Record<string, unknown>; totalTzs: number } {
  const saleId = randomUUID();
  const fineWeight = roundGrams(input.grossWeight * input.purity);
  const totalTzs = round2(fineWeight * input.unitPriceTzs);
  return {
    sale: {
      id: saleId,
      saleDate: `${input.saleDate}T00:00:00.000Z`,
      buyerName: input.buyerName,
      buyerContact: input.buyerContact,
      locationId: input.locationId,
      grossWeight: String(input.grossWeight),
      purity: String(input.purity),
      fineWeight: String(fineWeight),
      unitPriceTzs: String(input.unitPriceTzs),
      totalTzs: String(totalTzs),
      paymentMethod: input.paymentMethod,
      paymentReference: input.paymentReference,
      status: "SUBMITTED",
      notes: input.notes,
      createdById: options.createdById,
      approvedById: null,
      approvedAt: null,
      rejectionNote: null,
    },
    clearance: {
      id: clearanceId(saleId),
      sourceType: "gold_sale",
      sourceId: saleId,
      departmentCode: "GOLD",
      description: `Gold sale to ${input.buyerName}`,
      amount: String(totalTzs),
      status: "PENDING",
      requestedById: options.createdById,
      requestedAt: new Date().toISOString(),
      decidedById: null,
      decidedAt: null,
      decisionNote: null,
    },
    totalTzs,
  };
}

/** A cleared sale leaves custody: the movement that takes the fine gold out. */
export function goldSaleMovementRow(
  sale: Record<string, unknown>,
  options: { userId: string; at?: string },
): Record<string, unknown> {
  return {
    id: randomUUID(),
    movedAt: options.at ?? new Date().toISOString(),
    type: "SALE",
    locationId: String(sale.locationId ?? ""),
    saleId: String(sale.id ?? ""),
    grossWeight: String(sale.grossWeight ?? "0"),
    fineWeight: String(sale.fineWeight ?? "0"),
    purity: String(sale.purity ?? "0"),
    note: `Gold sale to ${String(sale.buyerName ?? "")}`,
    createdById: options.userId,
  };
}
