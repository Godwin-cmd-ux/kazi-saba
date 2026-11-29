"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { Prisma, type GoldSale } from "@prisma/client";
import { z } from "zod";
import type { Dictionary } from "@/i18n";
import { getDictionary } from "@/lib/locale";
import { clientInfoFromHeaders, requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { hasPermission } from "@/lib/rbac";
import { assertDepartmentAccess, canBypassMakerChecker } from "@/lib/hr/access";
import type { GoldActionState } from "@/lib/gold/form-state";
import {
  InsufficientStockError,
  availableFineAt,
  withSerializable,
} from "@/lib/gold/ledger";
import { purityFraction, roundGrams } from "@/lib/gold/format";
import { parseDateInput } from "@/lib/hr/format";
import { ensureFinanceClearance, requireSourceClearance } from "@/lib/finance/clearance";
import { roundMoney } from "@/lib/finance/format";
import { decisionReturnPath } from "@/lib/system/approvals";

const SELLER_TYPES = ["INDIVIDUAL", "COMPANY"] as const;
const ID_TYPES = ["NIDA", "PASSPORT", "DRIVER_LICENCE", "TIN", "LICENCE"] as const;
const RISK_RATINGS = ["LOW", "MEDIUM", "HIGH"] as const;
const PAYMENT_METHODS = ["CASH", "BANK_TRANSFER", "MOBILE_MONEY", "CHEQUE"] as const;

function text(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function optionalText(formData: FormData, key: string): string | undefined {
  const value = text(formData, key);
  return value.length > 0 ? value : undefined;
}

function numberValue(formData: FormData, key: string): number {
  const raw = text(formData, key);
  return raw.length > 0 ? Number(raw) : Number.NaN;
}

function optionalNumberValue(formData: FormData, key: string): number | undefined {
  const raw = text(formData, key);
  return raw.length > 0 ? Number(raw) : undefined;
}

function checkbox(formData: FormData, key: string): boolean {
  const value = formData.get(key);
  return typeof value === "string" && value.length > 0;
}

function denied(t: Dictionary): GoldActionState {
  return { status: "error", message: t.gold.validation.notAllowed };
}

function toFieldErrors(error: z.ZodError): GoldActionState {
  return { status: "error", fieldErrors: error.flatten().fieldErrors };
}

async function auditContext() {
  const headerStore = await headers();
  return clientInfoFromHeaders(headerStore).ipAddress;
}

function revalidateGold(path?: string) {
  revalidatePath("/system/approvals");
  revalidatePath("/gold");
  revalidatePath("/gold/kyc");
  revalidatePath("/gold/purchases");
  revalidatePath("/gold/inventory");
  revalidatePath("/gold/transfers");
  revalidatePath("/gold/sales");
  revalidatePath("/gold/register");
  revalidatePath("/finance/transactions");
  revalidatePath("/dashboard");
  if (path) revalidatePath(path);
}

const requiredDate = (t: Dictionary) =>
  z.custom<Date>((value) => value instanceof Date, { message: t.gold.validation.dateInvalid });
const dateInput = (formData: FormData, key: string) => parseDateInput(formData.get(key));

const weightField = (t: Dictionary) =>
  z.number().positive(t.gold.validation.positive).max(1_000_000, t.gold.validation.numberInvalid);
const purityField = (t: Dictionary) =>
  z
    .number()
    .min(1, t.gold.validation.invalidPurity)
    .max(100, t.gold.validation.invalidPurity);
const priceField = (t: Dictionary) =>
  z.number().positive(t.gold.validation.positive).max(1_000_000_000, t.gold.validation.numberInvalid);

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

export async function createKycAction(
  _prev: GoldActionState,
  formData: FormData,
): Promise<GoldActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "gold");
  const { t } = await getDictionary();
  if (!hasPermission(user, "gold.kyc.create")) return denied(t);

  const schema = z.object({
    legalName: z.string().trim().min(3, t.gold.validation.required).max(160),
    sellerType: z.enum(SELLER_TYPES),
    idType: z.enum(ID_TYPES),
    idNumber: z.string().trim().min(3, t.gold.validation.required).max(60),
    phone: z.string().trim().min(7, t.gold.validation.required).max(30),
    email: z.union([z.literal(""), z.string().email(t.gold.validation.numberInvalid)]),
    address: z.string().trim().min(3, t.gold.validation.required).max(240),
    beneficialOwner: z.string().trim().max(160).optional(),
    licenceRef: z.string().trim().max(120).optional(),
    sourceNotes: z.string().trim().max(600).optional(),
    riskRating: z.enum(RISK_RATINGS),
    notes: z.string().trim().max(600).optional(),
  });
  const parsed = schema.safeParse({
    legalName: text(formData, "legalName"),
    sellerType: text(formData, "sellerType") || "INDIVIDUAL",
    idType: text(formData, "idType") || "NIDA",
    idNumber: text(formData, "idNumber"),
    phone: text(formData, "phone"),
    email: text(formData, "email"),
    address: text(formData, "address"),
    beneficialOwner: optionalText(formData, "beneficialOwner"),
    licenceRef: optionalText(formData, "licenceRef"),
    sourceNotes: optionalText(formData, "sourceNotes"),
    riskRating: text(formData, "riskRating") || "MEDIUM",
    notes: optionalText(formData, "notes"),
  });
  if (!parsed.success) return toFieldErrors(parsed.error);
  const data = parsed.data;

  let kycId: string;
  try {
    const kyc = await prisma.sellerKyc.create({
      data: {
        legalName: data.legalName,
        sellerType: data.sellerType,
        idType: data.idType,
        idNumber: data.idNumber,
        phone: data.phone,
        email: data.email.length > 0 ? data.email : null,
        address: data.address,
        beneficialOwner: data.beneficialOwner ?? null,
        licenceRef: data.licenceRef ?? null,
        sourceNotes: data.sourceNotes ?? null,
        riskRating: data.riskRating,
        pepStatus: checkbox(formData, "pepStatus"),
        sanctionsChecked: checkbox(formData, "sanctionsChecked"),
        notes: data.notes ?? null,
        createdById: user.id,
      },
    });
    kycId = kyc.id;
  } catch (error) {
    if (isUniqueViolation(error)) {
      return { status: "error", fieldErrors: { idNumber: [t.gold.validation.alreadyProcessed] } };
    }
    return { status: "error", message: t.gold.validation.generic };
  }

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "gold.kyc.create",
    module: "gold",
    entityType: "SellerKyc",
    entityId: kycId,
    description: `Seller KYC registered for ${data.legalName}`,
    newValue: { idType: data.idType, riskRating: data.riskRating },
    ipAddress: await auditContext(),
  });

  revalidateGold("/gold/kyc");
  redirect(`/gold/kyc/${kycId}?saved=created`);
}

export async function verifyKycAction(
  _prev: GoldActionState,
  formData: FormData,
): Promise<GoldActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "gold");
  const { t } = await getDictionary();
  if (!hasPermission(user, "gold.kyc.verify")) return denied(t);

  const kycId = text(formData, "kycId");
  const returnTo = decisionReturnPath(formData);
  const kyc = await prisma.sellerKyc.findUnique({ where: { id: kycId } });
  if (!kyc) return { status: "error", message: t.gold.validation.notFound };
  if (kyc.status !== "PENDING") return { status: "error", message: t.gold.validation.alreadyProcessed };
  if (kyc.createdById === user.id && !canBypassMakerChecker(user)) {
    return { status: "error", message: t.gold.kyc.selfReview };
  }

  const reviewNote = optionalText(formData, "reviewNote");
  const updated = await prisma.sellerKyc.updateMany({
    where: { id: kycId, status: "PENDING" },
    data: {
      status: "VERIFIED",
      reviewedById: user.id,
      reviewedAt: new Date(),
      reviewNote: reviewNote ?? null,
    },
  });
  if (updated.count === 0) return { status: "error", message: t.gold.validation.alreadyProcessed };

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "gold.kyc.verify",
    module: "gold",
    entityType: "SellerKyc",
    entityId: kycId,
    description: `Seller KYC verified for ${kyc.legalName}`,
    newValue: { status: "VERIFIED" },
    ipAddress: await auditContext(),
  });

  revalidateGold(`/gold/kyc/${kycId}`);
  redirect(returnTo ?? `/gold/kyc/${kycId}?saved=verified`);
}

export async function rejectKycAction(
  _prev: GoldActionState,
  formData: FormData,
): Promise<GoldActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "gold");
  const { t } = await getDictionary();
  if (!hasPermission(user, "gold.kyc.verify")) return denied(t);

  const kycId = text(formData, "kycId");
  const returnTo = decisionReturnPath(formData);
  const reviewNote = text(formData, "reviewNote");
  if (reviewNote.length < 3) {
    return { status: "error", fieldErrors: { reviewNote: [t.gold.validation.required] } };
  }

  const kyc = await prisma.sellerKyc.findUnique({ where: { id: kycId } });
  if (!kyc) return { status: "error", message: t.gold.validation.notFound };
  if (kyc.status !== "PENDING") return { status: "error", message: t.gold.validation.alreadyProcessed };
  if (kyc.createdById === user.id && !canBypassMakerChecker(user)) {
    return { status: "error", message: t.gold.kyc.selfReview };
  }

  const updated = await prisma.sellerKyc.updateMany({
    where: { id: kycId, status: "PENDING" },
    data: {
      status: "REJECTED",
      reviewedById: user.id,
      reviewedAt: new Date(),
      reviewNote,
    },
  });
  if (updated.count === 0) return { status: "error", message: t.gold.validation.alreadyProcessed };

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "gold.kyc.reject",
    module: "gold",
    entityType: "SellerKyc",
    entityId: kycId,
    description: `Seller KYC rejected for ${kyc.legalName}`,
    newValue: { status: "REJECTED", reviewNote },
    ipAddress: await auditContext(),
  });

  revalidateGold(`/gold/kyc/${kycId}`);
  redirect(returnTo ?? `/gold/kyc/${kycId}?saved=rejected`);
}

export async function createPurchaseAction(
  _prev: GoldActionState,
  formData: FormData,
): Promise<GoldActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "gold");
  const { t } = await getDictionary();
  if (!hasPermission(user, "gold.purchases.create")) return denied(t);

  const schema = z.object({
    purchaseDate: requiredDate(t),
    kycId: z.string().min(1, t.gold.validation.required),
    grossWeight: weightField(t),
    purity: purityField(t),
    unitPriceTzs: priceField(t),
    deductions: z.number().min(0, t.gold.validation.numberInvalid).max(1_000_000_000),
    paymentMethod: z.enum(PAYMENT_METHODS),
    paymentReference: z.string().trim().max(120).optional(),
    notes: z.string().trim().max(600).optional(),
  });
  const parsed = schema.safeParse({
    purchaseDate: dateInput(formData, "purchaseDate"),
    kycId: text(formData, "kycId"),
    grossWeight: numberValue(formData, "grossWeight"),
    purity: numberValue(formData, "purity"),
    unitPriceTzs: numberValue(formData, "unitPriceTzs"),
    deductions: optionalNumberValue(formData, "deductions") ?? 0,
    paymentMethod: text(formData, "paymentMethod") || "BANK_TRANSFER",
    paymentReference: optionalText(formData, "paymentReference"),
    notes: optionalText(formData, "notes"),
  });
  if (!parsed.success) return toFieldErrors(parsed.error);
  const data = parsed.data;

  const kyc = await prisma.sellerKyc.findUnique({ where: { id: data.kycId } });
  if (!kyc) return { status: "error", fieldErrors: { kycId: [t.gold.validation.notFound] } };
  if (kyc.status !== "VERIFIED") {
    return { status: "error", fieldErrors: { kycId: [t.gold.validation.kycNotVerified] } };
  }

  const purity = purityFraction(data.purity);
  const fineWeight = roundGrams(data.grossWeight * purity);
  const grossValue = roundMoney(fineWeight * data.unitPriceTzs);
  if (data.deductions > grossValue) {
    return { status: "error", fieldErrors: { deductions: [t.gold.validation.deductionsExceed] } };
  }
  const netPayable = roundMoney(grossValue - data.deductions);

  const purchase = await withSerializable(async (tx) => {
    const created = await tx.goldPurchase.create({
      data: {
        purchaseDate: data.purchaseDate,
        kycId: kyc.id,
        grossWeight: String(roundGrams(data.grossWeight)),
        purity: String(purity),
        fineWeight: String(fineWeight),
        unitPriceTzs: String(roundMoney(data.unitPriceTzs)),
        grossValue: String(grossValue),
        deductions: String(roundMoney(data.deductions)),
        netPayable: String(netPayable),
        paymentMethod: data.paymentMethod,
        paymentReference: data.paymentReference ?? null,
        notes: data.notes ?? null,
        createdById: user.id,
      },
    });
    await ensureFinanceClearance(tx, {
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
    description: `Gold purchase from ${kyc.legalName}: ${fineWeight} g fine at ${data.unitPriceTzs} TSh/g`,
    newValue: {
      grossWeight: String(data.grossWeight),
      purity: String(purity),
      netPayable: String(netPayable),
    },
    ipAddress: await auditContext(),
  });

  revalidateGold("/gold/purchases");
  redirect(`/gold/purchases/${purchase.id}?saved=created`);
}

export async function approvePurchaseAction(
  _prev: GoldActionState,
  _formData: FormData,
): Promise<GoldActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "gold");
  const { t } = await getDictionary();
  if (!hasPermission(user, "gold.purchases.approve")) return denied(t);
  return denied(t);
}

export async function rejectPurchaseAction(
  _prev: GoldActionState,
  _formData: FormData,
): Promise<GoldActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "gold");
  const { t } = await getDictionary();
  if (!hasPermission(user, "gold.purchases.approve")) return denied(t);
  return denied(t);
}

export async function receivePurchaseAction(
  _prev: GoldActionState,
  formData: FormData,
): Promise<GoldActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "gold");
  const { t } = await getDictionary();
  if (!hasPermission(user, "gold.purchases.receive")) return denied(t);

  const purchaseId = text(formData, "purchaseId");
  const locationId = text(formData, "locationId");
  if (!locationId) {
    return { status: "error", fieldErrors: { locationId: [t.gold.validation.required] } };
  }
  const custodyNote = optionalText(formData, "custodyNote");

  const purchase = await prisma.goldPurchase.findUnique({
    where: { id: purchaseId },
    include: { kyc: { select: { legalName: true } } },
  });
  if (!purchase) return { status: "error", message: t.gold.validation.notFound };
  if (purchase.status !== "APPROVED") return { status: "error", message: t.gold.purchases.custodyPending };

  const location = await prisma.location.findUnique({ where: { id: locationId } });
  if (!location) return { status: "error", fieldErrors: { locationId: [t.gold.validation.notFound] } };

  try {
    await withSerializable(async (tx) => {
      const current = await tx.goldPurchase.findUnique({ where: { id: purchase.id }, select: { status: true } });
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
      await tx.goldPurchase.update({
        where: { id: purchase.id },
        data: {
          status: "RECEIVED",
          custodyLocationId: location.id,
          receivedById: user.id,
          receivedAt: new Date(),
          custodyNote: custodyNote ?? null,
        },
      });
    });
  } catch (error) {
    if (error instanceof Error && error.message === "CLEARANCE_REQUIRED") {
      return { status: "error", message: t.gold.purchases.custodyPending };
    }
    if (isUniqueViolation(error)) {
      return { status: "error", message: t.gold.validation.alreadyProcessed };
    }
    return { status: "error", message: t.gold.validation.generic };
  }

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "gold.purchase.receive",
    module: "gold",
    entityType: "GoldPurchase",
    entityId: purchase.id,
    description: `Gold received into custody at ${location.name}: ${purchase.fineWeight} g fine`,
    newValue: { status: "RECEIVED", location: location.code },
    ipAddress: await auditContext(),
  });

  revalidateGold(`/gold/purchases/${purchaseId}`);
  redirect(`/gold/purchases/${purchaseId}?saved=received`);
}

export async function createTransferAction(
  _prev: GoldActionState,
  formData: FormData,
): Promise<GoldActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "gold");
  const { t } = await getDictionary();
  if (!hasPermission(user, "gold.transfers.create")) return denied(t);

  const schema = z.object({
    transferDate: requiredDate(t),
    fromLocationId: z.string().min(1, t.gold.validation.required),
    toLocationId: z.string().min(1, t.gold.validation.required),
    grossWeight: weightField(t),
    purity: purityField(t),
    notes: z.string().trim().max(600).optional(),
  });
  const parsed = schema.safeParse({
    transferDate: dateInput(formData, "transferDate"),
    fromLocationId: text(formData, "fromLocationId"),
    toLocationId: text(formData, "toLocationId"),
    grossWeight: numberValue(formData, "grossWeight"),
    purity: numberValue(formData, "purity"),
    notes: optionalText(formData, "notes"),
  });
  if (!parsed.success) return toFieldErrors(parsed.error);
  const data = parsed.data;

  if (data.fromLocationId === data.toLocationId) {
    return { status: "error", fieldErrors: { toLocationId: [t.gold.validation.sameLocation] } };
  }
  const locations = await prisma.location.findMany({
    where: { id: { in: [data.fromLocationId, data.toLocationId] } },
    select: { id: true, name: true },
  });
  if (locations.length !== 2) return { status: "error", message: t.gold.validation.notFound };

  const purity = purityFraction(data.purity);
  const fineWeight = roundGrams(data.grossWeight * purity);

  let transferId: string;
  try {
    transferId = await withSerializable(async (tx) => {
      await tx.location.update({
        where: { id: data.fromLocationId },
        data: { updatedAt: new Date() },
      });
      const available = await availableFineAt(tx, data.fromLocationId);
      if (available + 0.00001 < fineWeight) throw new InsufficientStockError();

      const transfer = await tx.goldTransfer.create({
        data: {
          transferDate: data.transferDate,
          fromLocationId: data.fromLocationId,
          toLocationId: data.toLocationId,
          grossWeight: String(roundGrams(data.grossWeight)),
          purity: String(purity),
          fineWeight: String(fineWeight),
          notes: data.notes ?? null,
          createdById: user.id,
        },
      });
      await tx.goldMovement.create({
        data: {
          movedAt: data.transferDate,
          type: "TRANSFER_OUT",
          locationId: data.fromLocationId,
          transferId: transfer.id,
          grossWeight: String(roundGrams(data.grossWeight)),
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
      return { status: "error", fieldErrors: { grossWeight: [t.gold.validation.insufficientGold] } };
    }
    return { status: "error", message: t.gold.validation.concurrency };
  }

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "gold.transfer.create",
    module: "gold",
    entityType: "GoldTransfer",
    entityId: transferId,
    description: `Gold transfer dispatched: ${fineWeight} g fine`,
    newValue: { from: data.fromLocationId, to: data.toLocationId },
    ipAddress: await auditContext(),
  });

  revalidateGold("/gold/transfers");
  redirect(`/gold/transfers/${transferId}?saved=created`);
}

export async function receiveTransferAction(
  _prev: GoldActionState,
  formData: FormData,
): Promise<GoldActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "gold");
  const { t } = await getDictionary();
  if (!hasPermission(user, "gold.transfers.receive")) return denied(t);

  const transferId = text(formData, "transferId");
  const returnTo = decisionReturnPath(formData);
  const receiveNote = optionalText(formData, "receiveNote");

  const transfer = await prisma.goldTransfer.findUnique({ where: { id: transferId } });
  if (!transfer) return { status: "error", message: t.gold.validation.notFound };
  if (transfer.status !== "IN_TRANSIT") return { status: "error", message: t.gold.validation.alreadyProcessed };
  if (transfer.createdById === user.id && !canBypassMakerChecker(user)) {
    return { status: "error", message: t.gold.transfers.selfReceive };
  }

  let outcome: "received" | "invalid" | "self";
  try {
    outcome = await withSerializable(async (tx) => {
      const current = await tx.goldTransfer.findUnique({ where: { id: transferId } });
      if (!current || current.status !== "IN_TRANSIT") return "invalid";
      if (current.createdById === user.id && !canBypassMakerChecker(user)) return "self";
      const updated = await tx.goldTransfer.updateMany({
        where: { id: current.id, status: "IN_TRANSIT" },
        data: {
          status: "RECEIVED",
          receivedById: user.id,
          receivedAt: new Date(),
          receiveNote: receiveNote ?? null,
        },
      });
      if (updated.count === 0) return "invalid";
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
      return "received";
    });
  } catch {
    return { status: "error", message: t.gold.validation.generic };
  }
  if (outcome === "self") return { status: "error", message: t.gold.transfers.selfReceive };
  if (outcome === "invalid") return { status: "error", message: t.gold.validation.alreadyProcessed };

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "gold.transfer.receive",
    module: "gold",
    entityType: "GoldTransfer",
    entityId: transfer.id,
    description: `Gold transfer received: ${transfer.fineWeight} g fine`,
    newValue: { status: "RECEIVED" },
    ipAddress: await auditContext(),
  });

  revalidateGold(`/gold/transfers/${transferId}`);
  redirect(returnTo ?? `/gold/transfers/${transferId}?saved=received`);
}

export async function createSaleAction(
  _prev: GoldActionState,
  formData: FormData,
): Promise<GoldActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "gold");
  const { t } = await getDictionary();
  if (!hasPermission(user, "gold.sales.create")) return denied(t);

  const schema = z.object({
    saleDate: requiredDate(t),
    buyerName: z.string().trim().min(2, t.gold.validation.required).max(160),
    buyerContact: z.string().trim().max(120).optional(),
    locationId: z.string().min(1, t.gold.validation.required),
    grossWeight: weightField(t),
    purity: purityField(t),
    unitPriceTzs: priceField(t),
    paymentMethod: z.enum(PAYMENT_METHODS),
    paymentReference: z.string().trim().max(120).optional(),
    notes: z.string().trim().max(600).optional(),
  });
  const parsed = schema.safeParse({
    saleDate: dateInput(formData, "saleDate"),
    buyerName: text(formData, "buyerName"),
    buyerContact: optionalText(formData, "buyerContact"),
    locationId: text(formData, "locationId"),
    grossWeight: numberValue(formData, "grossWeight"),
    purity: numberValue(formData, "purity"),
    unitPriceTzs: numberValue(formData, "unitPriceTzs"),
    paymentMethod: text(formData, "paymentMethod") || "BANK_TRANSFER",
    paymentReference: optionalText(formData, "paymentReference"),
    notes: optionalText(formData, "notes"),
  });
  if (!parsed.success) return toFieldErrors(parsed.error);
  const data = parsed.data;

  const location = await prisma.location.findUnique({ where: { id: data.locationId } });
  if (!location) return { status: "error", fieldErrors: { locationId: [t.gold.validation.notFound] } };

  const purity = purityFraction(data.purity);
  const fineWeight = roundGrams(data.grossWeight * purity);
  const totalTzs = roundMoney(fineWeight * data.unitPriceTzs);

  let sale: GoldSale;
  try {
    sale = await withSerializable(async (tx) => {
    await tx.location.update({
      where: { id: location.id },
      data: { updatedAt: new Date() },
    });
    const available = await availableFineAt(tx, location.id);
    if (available + 0.00001 < fineWeight) throw new InsufficientStockError();
    const created = await tx.goldSale.create({
      data: {
        saleDate: data.saleDate,
        buyerName: data.buyerName,
        buyerContact: data.buyerContact ?? null,
        locationId: location.id,
        grossWeight: String(roundGrams(data.grossWeight)),
        purity: String(purity),
        fineWeight: String(fineWeight),
        unitPriceTzs: String(roundMoney(data.unitPriceTzs)),
        totalTzs: String(totalTzs),
        paymentMethod: data.paymentMethod,
        paymentReference: data.paymentReference ?? null,
        notes: data.notes ?? null,
        createdById: user.id,
      },
    });
    await ensureFinanceClearance(tx, {
      sourceType: "gold_sale",
      sourceId: created.id,
      departmentCode: "GOLD",
      description: `Gold sale to ${data.buyerName}`,
      amount: totalTzs,
      requestedById: user.id,
    });
    return created;
    });
  } catch (error) {
    if (error instanceof InsufficientStockError) {
      return { status: "error", fieldErrors: { grossWeight: [t.gold.validation.insufficientGold] } };
    }
    return { status: "error", message: t.gold.validation.concurrency };
  }

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "gold.sale.create",
    module: "gold",
    entityType: "GoldSale",
    entityId: sale.id,
    description: `Gold sale to ${data.buyerName}: ${fineWeight} g fine for ${totalTzs} TSh`,
    newValue: { grossWeight: String(data.grossWeight), purity: String(purity), totalTzs: String(totalTzs) },
    ipAddress: await auditContext(),
  });

  revalidateGold("/gold/sales");
  redirect(`/gold/sales/${sale.id}?saved=created`);
}

export async function approveSaleAction(
  _prev: GoldActionState,
  _formData: FormData,
): Promise<GoldActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "gold");
  const { t } = await getDictionary();
  if (!hasPermission(user, "gold.sales.approve")) return denied(t);
  return denied(t);
}

export async function rejectSaleAction(
  _prev: GoldActionState,
  _formData: FormData,
): Promise<GoldActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "gold");
  const { t } = await getDictionary();
  if (!hasPermission(user, "gold.sales.approve")) return denied(t);
  return denied(t);
}
