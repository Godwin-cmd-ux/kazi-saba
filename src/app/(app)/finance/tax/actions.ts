"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import type { Dictionary } from "@/i18n";
import { getDictionary } from "@/lib/locale";
import { clientInfoFromHeaders, requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { hasPermission } from "@/lib/rbac";
import { assertDepartmentAccess } from "@/lib/hr/access";
import type { FinanceActionState } from "@/lib/finance/form-state";
import { withSerializable } from "@/lib/finance/ledger";
import {
  COMPANY_TAX_TYPES,
  buildTaxSnapshot,
  calculateCompanyTax,
  calculationOutstanding,
  money,
  parseTaxDate,
  previousRuleEnd,
  selectEffectiveRule,
  taxDateValue,
  type CompanyTaxProfile,
  type EffectiveTaxRule,
} from "@/lib/finance/tax";

const MAX_AMOUNT = 100_000_000_000_000;
const MONEY_INPUT = z.number().finite().min(0).max(MAX_AMOUNT);
const DATE_INPUT = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const CALCULATION_INPUT_KEYS = [
  "totalIncome", "deductibleExpenses", "capitalAllowances", "nonDeductibleAddbacks", "otherAdjustments",
  "eligibleLossesBroughtForward", "eligibleTaxCredits", "salesAmount", "allowableInputTaxCredits",
  "otherOutputTax", "otherVatAdjustments", "withheldOutputTax", "grossPayment", "exemptPortion", "grossEmoluments",
] as const;
const CHECK_INPUT_KEYS = [
  "lossEligibilityConfirmed", "incomeClassificationConfirmed", "miningLossReliefEligibilityConfirmed",
  "withheldCertificateConfirmed", "discountSupplyConfirmed", "withholdingClassConfirmed", "treatyReliefChecked",
] as const;
const TEXT_INPUT_KEYS = ["lossReliefRegime", "recipientResidence", "paymentCategory"] as const;

type TaxRuleRow = {
  id: string;
  key: string;
  taxType: "CIT" | "VAT" | "WHT" | "SDL" | "OTHER";
  label: string;
  effectiveFrom: Date;
  effectiveTo: Date | null;
  rate: Prisma.Decimal;
  threshold: Prisma.Decimal | null;
  configuration: Prisma.JsonValue;
  sourceTitle: string;
  sourceUrl: string;
  notes: string | null;
  isActive: boolean;
};

function asRule(row: TaxRuleRow): EffectiveTaxRule {
  return {
    ...row,
    rate: Number(row.rate),
    threshold: row.threshold === null ? null : Number(row.threshold),
    configuration: row.configuration && typeof row.configuration === "object" && !Array.isArray(row.configuration)
      ? row.configuration as Record<string, unknown>
      : {},
  };
}

function asProfile(row: {
  id: string;
  legalName: string | null;
  tin: string | null;
  jurisdiction: string;
  taxYearStartMonth: number | null;
  configuration: Prisma.JsonValue;
} | null): CompanyTaxProfile {
  return {
    id: row?.id ?? "company",
    legalName: row?.legalName,
    tin: row?.tin,
    jurisdiction: row?.jurisdiction ?? "TANZANIA_MAINLAND",
    taxYearStartMonth: row?.taxYearStartMonth,
    configuration: row?.configuration && typeof row.configuration === "object" && !Array.isArray(row.configuration)
      ? row.configuration as Record<string, unknown>
      : {},
  };
}

function text(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function checked(formData: FormData, key: string): boolean {
  return formData.get(key) === "on" || formData.get(key) === "true";
}

function optionalNumber(formData: FormData, key: string): number | undefined {
  const value = text(formData, key);
  return value ? Number(value) : undefined;
}

function denied(t: Dictionary): FinanceActionState {
  return { status: "error", message: t.finance.tax.validation.notAllowed };
}

function failure(message: string): FinanceActionState {
  return { status: "error", message };
}

function fieldErrors(error: z.ZodError): FinanceActionState {
  return { status: "error", fieldErrors: error.flatten().fieldErrors };
}

function validDate(value: string): Date | null {
  return parseTaxDate(value);
}

function uniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

async function auditIp(): Promise<string | null> {
  return clientInfoFromHeaders(await headers()).ipAddress;
}

async function taxUser(permission: string) {
  const user = await requireUser();
  assertDepartmentAccess(user, "finance");
  if (!hasPermission(user, permission)) return null;
  return user;
}

function revalidateTax(path?: string) {
  revalidatePath("/finance/tax");
  revalidatePath("/finance/tax/rules");
  revalidatePath("/finance/tax/settings");
  if (path) revalidatePath(path);
}

function officialTanzaniaSource(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && (url.hostname === "go.tz" || url.hostname.endsWith(".go.tz"));
  } catch {
    return false;
  }
}

const calculationSchema = z.object({
  taxType: z.enum(COMPANY_TAX_TYPES),
  ruleKey: z.string().trim().min(2).max(100),
  periodStart: DATE_INPUT,
  periodEnd: DATE_INPUT,
  notes: z.string().trim().max(2000).optional(),
});

export async function createCompanyTaxCalculationAction(
  _prev: FinanceActionState,
  formData: FormData,
): Promise<FinanceActionState> {
  const user = await taxUser("finance.tax.create");
  const { t } = await getDictionary();
  if (!user) return denied(t);
  const parsed = calculationSchema.safeParse(Object.fromEntries([
    "taxType", "ruleKey", "periodStart", "periodEnd", "notes",
  ].map((key) => [key, text(formData, key)])));
  if (!parsed.success) return fieldErrors(parsed.error);
  const periodStart = validDate(parsed.data.periodStart);
  const periodEnd = validDate(parsed.data.periodEnd);
  if (!periodStart || !periodEnd) return failure(t.finance.tax.validation.dateInvalid);

  let created!: { id: string };
  try {
    const [rows, profileRow] = await Promise.all([
      prisma.companyTaxRule.findMany({ where: { key: parsed.data.ruleKey, taxType: parsed.data.taxType } }),
      prisma.companyTaxProfile.findUnique({ where: { id: "company" } }),
    ]);
    const selection = selectEffectiveRule(rows.map(asRule), parsed.data.taxType, { periodStart, periodEnd }, parsed.data.ruleKey);
    if (!selection.ok) return failure(selection.message);
    if (!officialTanzaniaSource(selection.rule.sourceUrl)) return failure(t.finance.tax.validation.officialSourceRequired);
    const profile = asProfile(profileRow);
    const inputs: Record<string, unknown> = {
      periodStart: parsed.data.periodStart,
      periodEnd: parsed.data.periodEnd,
      salesIncludeVat: checked(formData, "salesIncludeVat"),
    };
    for (const key of CALCULATION_INPUT_KEYS) {
      const value = text(formData, key);
      inputs[key] = value ? Number(value) : undefined;
    }
    for (const key of CHECK_INPUT_KEYS) inputs[key] = checked(formData, key);
    for (const key of TEXT_INPUT_KEYS) inputs[key] = text(formData, key);
    const calculation = calculateCompanyTax(parsed.data.taxType, selection.rule, profile, inputs);
    const snapshot = buildTaxSnapshot(selection.rule, profile, calculation);

    created = await withSerializable(async (tx) => {
      const duplicate = await tx.companyTaxCalculation.findFirst({
        where: {
          taxType: parsed.data.taxType,
          periodStart,
          periodEnd,
          ruleId: selection.rule.id,
        },
        select: { id: true },
      });
      if (duplicate) throw new Error(t.finance.tax.validation.duplicate);
      return tx.companyTaxCalculation.create({
        data: {
          taxType: parsed.data.taxType,
          periodStart,
          periodEnd,
          status: "ESTIMATED",
          baseAmount: String(calculation.baseAmount),
          deductions: String(calculation.deductions),
          adjustments: String(calculation.adjustments),
          taxableAmount: String(calculation.taxableAmount),
          rate: String(calculation.rate),
          estimatedAmount: String(calculation.estimatedAmount),
          ruleId: selection.rule.id,
          ruleSnapshot: snapshot.ruleSnapshot as Prisma.InputJsonValue,
          inputs: snapshot.inputs as Prisma.InputJsonValue,
          notes: parsed.data.notes || null,
          createdById: user.id,
        },
        select: { id: true },
      });
    });
    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: "finance.tax.estimate",
      module: "finance",
      entityType: "CompanyTaxCalculation",
      entityId: created.id,
      description: `Created ${parsed.data.taxType} estimate for ${parsed.data.periodStart} to ${parsed.data.periodEnd}`,
      newValue: snapshot as unknown as Prisma.InputJsonValue,
      ipAddress: await auditIp(),
    });
  } catch (error) {
    if (uniqueViolation(error)) return failure(t.finance.tax.validation.duplicate);
    return failure(error instanceof Error ? error.message : t.finance.tax.validation.calculationFailed);
  }
  revalidateTax();
  redirect(`/finance/tax/${created.id}?saved=estimated`);
}

const assessmentSchema = z.object({
  calculationId: z.string().min(1),
  assessedAmount: MONEY_INPUT,
  assessmentDate: DATE_INPUT,
  assessmentReference: z.string().trim().min(3).max(200),
  externalAssessmentConfirmed: z.literal(true),
});

export async function assessCompanyTaxAction(
  _prev: FinanceActionState,
  formData: FormData,
): Promise<FinanceActionState> {
  const user = await taxUser("finance.tax.assess");
  const { t } = await getDictionary();
  if (!user) return denied(t);
  const parsed = assessmentSchema.safeParse({
    calculationId: text(formData, "calculationId"),
    assessedAmount: optionalNumber(formData, "assessedAmount"),
    assessmentDate: text(formData, "assessmentDate"),
    assessmentReference: text(formData, "assessmentReference"),
    externalAssessmentConfirmed: checked(formData, "externalAssessmentConfirmed"),
  });
  if (!parsed.success) return fieldErrors(parsed.error);
  const assessedAt = validDate(parsed.data.assessmentDate);
  if (!assessedAt) return failure(t.finance.tax.validation.dateInvalid);
  const amount = money(parsed.data.assessedAmount);

  try {
    const result = await withSerializable(async (tx) => {
      const current = await tx.companyTaxCalculation.findUnique({ where: { id: parsed.data.calculationId } });
      if (!current) throw new Error(t.finance.tax.validation.notFound);
      if (current.status !== "ESTIMATED") throw new Error(t.finance.tax.validation.assessmentState);
      const updated = await tx.companyTaxCalculation.updateMany({
        where: { id: current.id, status: "ESTIMATED" },
        data: { assessedAmount: String(amount), status: "ASSESSED", updatedById: user.id },
      });
      if (updated.count !== 1) throw new Error(t.finance.tax.validation.assessmentState);
      return { oldAssessedAmount: current.assessedAmount?.toString() ?? null, oldStatus: current.status };
    });
    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: "finance.tax.assess",
      module: "finance",
      entityType: "CompanyTaxCalculation",
      entityId: parsed.data.calculationId,
      description: `Recorded external TRA assessment ${parsed.data.assessmentReference}`,
      oldValue: result,
      newValue: { assessedAmount: String(amount), status: "ASSESSED", assessmentDate: parsed.data.assessmentDate, assessmentReference: parsed.data.assessmentReference },
      ipAddress: await auditIp(),
    });
  } catch (error) {
    return failure(error instanceof Error ? error.message : t.finance.tax.validation.assessmentFailed);
  }
  revalidateTax(`/finance/tax/${parsed.data.calculationId}`);
  redirect(`/finance/tax/${parsed.data.calculationId}?saved=assessed`);
}

const paymentSchema = z.object({
  calculationId: z.string().min(1),
  paymentAmount: MONEY_INPUT.positive(),
  paymentDate: DATE_INPUT,
  paymentReference: z.string().trim().min(3).max(200),
  externalPaymentConfirmed: z.literal(true),
});

export async function recordCompanyTaxPaymentAction(
  _prev: FinanceActionState,
  formData: FormData,
): Promise<FinanceActionState> {
  const user = await taxUser("finance.tax.assess");
  const { t } = await getDictionary();
  if (!user) return denied(t);
  const parsed = paymentSchema.safeParse({
    calculationId: text(formData, "calculationId"),
    paymentAmount: optionalNumber(formData, "paymentAmount"),
    paymentDate: text(formData, "paymentDate"),
    paymentReference: text(formData, "paymentReference"),
    externalPaymentConfirmed: checked(formData, "externalPaymentConfirmed"),
  });
  if (!parsed.success) return fieldErrors(parsed.error);
  const paidAt = validDate(parsed.data.paymentDate);
  if (!paidAt) return failure(t.finance.tax.validation.dateInvalid);
  const paymentAmount = money(parsed.data.paymentAmount);

  let result!: {
    oldPaidAmount: string;
    oldPaidAt: Date | null;
    oldStatus: string;
    newPaidAmount: string;
    newStatus: "PAID" | "ASSESSED";
  };
  try {
    result = await withSerializable(async (tx) => {
      const current = await tx.companyTaxCalculation.findUnique({ where: { id: parsed.data.calculationId } });
      if (!current) throw new Error(t.finance.tax.validation.notFound);
      if (current.status === "PAID") throw new Error(t.finance.tax.validation.paymentState);
      if (current.status !== "ASSESSED" || current.assessedAmount === null) throw new Error(t.finance.tax.validation.assessmentRequired);
      const outstanding = calculationOutstanding(Number(current.assessedAmount), Number(current.paidAmount));
      if (paymentAmount > outstanding) throw new Error(t.finance.tax.validation.overpayment);
      const paidAmount = money(Number(current.paidAmount) + paymentAmount);
      const status = paidAmount >= Number(current.assessedAmount) ? "PAID" : "ASSESSED";
      const updated = await tx.companyTaxCalculation.updateMany({
        where: {
          id: current.id,
          status: "ASSESSED",
          assessedAmount: current.assessedAmount,
          paidAmount: current.paidAmount,
        },
        data: { paidAmount: String(paidAmount), paidAt, status, updatedById: user.id },
      });
      if (updated.count !== 1) throw new Error(t.finance.tax.validation.paymentState);
      return { oldPaidAmount: current.paidAmount.toString(), oldPaidAt: current.paidAt, oldStatus: current.status, newPaidAmount: String(paidAmount), newStatus: status };
    });
    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: "finance.tax.payment.record",
      module: "finance",
      entityType: "CompanyTaxCalculation",
      entityId: parsed.data.calculationId,
      description: `Recorded evidence of external payment ${parsed.data.paymentReference}`,
      oldValue: { paidAmount: result.oldPaidAmount, paidAt: result.oldPaidAt, status: result.oldStatus },
      newValue: { paymentAmount: String(paymentAmount), paidAmount: result.newPaidAmount, paymentDate: parsed.data.paymentDate, paymentReference: parsed.data.paymentReference, status: result.newStatus },
      ipAddress: await auditIp(),
    });
  } catch (error) {
    return failure(error instanceof Error ? error.message : t.finance.tax.validation.paymentFailed);
  }
  revalidateTax(`/finance/tax/${parsed.data.calculationId}`);
  redirect(`/finance/tax/${parsed.data.calculationId}?saved=${result.newStatus === "PAID" ? "paid" : "payment"}`);
}

const profileSchema = z.object({
  legalName: z.string().trim().min(2).max(200),
  tin: z.string().trim().min(2).max(80),
  jurisdiction: z.literal("TANZANIA_MAINLAND"),
  taxYearStartMonth: z.coerce.number().int().min(1).max(12),
  residence: z.enum(["MAINLAND_RESIDENT", "NON_RESIDENT", ""]),
  vatRegistration: z.boolean(),
  vatRegistrationNumber: z.string().trim().max(100).optional(),
  specialVatEligibilityNotice: z.string().trim().max(300).optional(),
  specialVatElectronicPayment: z.boolean(),
  withholdingClasses: z.array(z.string().trim().min(2).max(100)).max(20),
  payrollHeadcount: z.coerce.number().int().min(0).max(1_000_000),
});

export async function saveCompanyTaxProfileAction(
  _prev: FinanceActionState,
  formData: FormData,
): Promise<FinanceActionState> {
  const user = await taxUser("finance.tax.configure");
  const { t } = await getDictionary();
  if (!user) return denied(t);
  const parsed = profileSchema.safeParse({
    legalName: text(formData, "legalName"),
    tin: text(formData, "tin"),
    jurisdiction: "TANZANIA_MAINLAND",
    taxYearStartMonth: optionalNumber(formData, "taxYearStartMonth"),
    residence: text(formData, "residence"),
    vatRegistration: checked(formData, "vatRegistration"),
    vatRegistrationNumber: text(formData, "vatRegistrationNumber") || undefined,
    specialVatEligibilityNotice: text(formData, "specialVatEligibilityNotice") || undefined,
    specialVatElectronicPayment: checked(formData, "specialVatElectronicPayment"),
    withholdingClasses: formData.getAll("withholdingClass").map(String),
    payrollHeadcount: optionalNumber(formData, "payrollHeadcount"),
  });
  if (!parsed.success) return fieldErrors(parsed.error);
  if (parsed.data.vatRegistration && !parsed.data.vatRegistrationNumber) {
    return { status: "error", fieldErrors: { vatRegistrationNumber: [t.finance.tax.validation.vatNumberRequired] } };
  }
  const classRows = await prisma.companyTaxRule.findMany({ where: { taxType: "WHT" }, select: { key: true }, distinct: ["key"] });
  const knownClasses = new Set(classRows.map((row) => row.key));
  if (parsed.data.withholdingClasses.some((key) => !knownClasses.has(key))) return failure(t.finance.tax.validation.unknownWithholdingClass);
  const configuration = {
    residence: parsed.data.residence,
    vatRegistration: parsed.data.vatRegistration,
    vatRegistrationNumber: parsed.data.vatRegistrationNumber ?? "",
    specialVatEligibilityNotice: parsed.data.specialVatEligibilityNotice ?? "",
    specialVatElectronicPayment: parsed.data.specialVatElectronicPayment,
    withholdingClasses: parsed.data.withholdingClasses,
    payrollHeadcount: parsed.data.payrollHeadcount,
  };
  try {
    const previous = await prisma.companyTaxProfile.findUnique({ where: { id: "company" } });
    await prisma.companyTaxProfile.upsert({
      where: { id: "company" },
      create: {
        id: "company", legalName: parsed.data.legalName, tin: parsed.data.tin,
        jurisdiction: parsed.data.jurisdiction, taxYearStartMonth: parsed.data.taxYearStartMonth,
        configuration, updatedById: user.id,
      },
      update: {
        legalName: parsed.data.legalName, tin: parsed.data.tin, jurisdiction: parsed.data.jurisdiction,
        taxYearStartMonth: parsed.data.taxYearStartMonth, configuration, updatedById: user.id,
      },
    });
    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: "finance.tax.profile.configure",
      module: "finance",
      entityType: "CompanyTaxProfile",
      entityId: "company",
      description: "Updated company tax institution configuration",
      oldValue: previous ? { legalName: previous.legalName, tin: previous.tin, jurisdiction: previous.jurisdiction, taxYearStartMonth: previous.taxYearStartMonth, configuration: previous.configuration as Prisma.InputJsonValue } : undefined,
      newValue: { legalName: parsed.data.legalName, tin: parsed.data.tin, jurisdiction: parsed.data.jurisdiction, taxYearStartMonth: parsed.data.taxYearStartMonth, configuration },
      ipAddress: await auditIp(),
    });
  } catch (error) {
    return failure(error instanceof Error ? error.message : t.finance.tax.validation.profileFailed);
  }
  revalidateTax("/finance/tax/settings");
  redirect("/finance/tax/settings?saved=profile");
}

const ruleSchema = z.object({
  taxType: z.enum(COMPANY_TAX_TYPES),
  key: z.string().trim().regex(/^[a-z][a-z0-9_]{1,79}$/),
  label: z.string().trim().min(3).max(200),
  effectiveFrom: DATE_INPUT,
  effectiveTo: DATE_INPUT.optional(),
  ratePercent: z.number().finite().min(0).max(100),
  threshold: MONEY_INPUT.optional(),
  sourceTitle: z.string().trim().min(3).max(200),
  sourceUrl: z.string().trim().url().max(1000),
  notes: z.string().trim().max(2000).optional(),
  isActive: z.boolean(),
  closePrevious: z.boolean(),
  basis: z.enum(["TAXABLE_INCOME", "NET_VAT", "WHT_SERVICE", "GROSS_EMOLUMENTS"]),
  expectedResidence: z.enum(["RESIDENT", "NON_RESIDENT"]).optional(),
  final: z.boolean(),
  creditable: z.boolean(),
  minimumEmployees: z.coerce.number().int().min(0).max(1_000_000),
  miningLossFloor: z.boolean(),
  miningLossFloorPercent: z.coerce.number().min(0).max(100),
});

export async function createCompanyTaxRuleAction(
  _prev: FinanceActionState,
  formData: FormData,
): Promise<FinanceActionState> {
  const user = await taxUser("finance.tax.configure");
  const { t } = await getDictionary();
  if (!user) return denied(t);
  const parsed = ruleSchema.safeParse({
    taxType: text(formData, "taxType"),
    key: text(formData, "key"),
    label: text(formData, "label"),
    effectiveFrom: text(formData, "effectiveFrom"),
    effectiveTo: text(formData, "effectiveTo") || undefined,
    ratePercent: optionalNumber(formData, "ratePercent"),
    threshold: optionalNumber(formData, "threshold"),
    sourceTitle: text(formData, "sourceTitle"),
    sourceUrl: text(formData, "sourceUrl"),
    notes: text(formData, "notes") || undefined,
    isActive: checked(formData, "isActive"),
    closePrevious: checked(formData, "closePrevious"),
    basis: text(formData, "basis"),
    expectedResidence: text(formData, "expectedResidence") || undefined,
    final: checked(formData, "final"),
    creditable: checked(formData, "creditable"),
    minimumEmployees: optionalNumber(formData, "minimumEmployees"),
    miningLossFloor: checked(formData, "miningLossFloor"),
    miningLossFloorPercent: optionalNumber(formData, "miningLossFloorPercent"),
  });
  if (!parsed.success) return fieldErrors(parsed.error);
  const effectiveFrom = validDate(parsed.data.effectiveFrom);
  const effectiveTo = parsed.data.effectiveTo ? validDate(parsed.data.effectiveTo) : null;
  if (!effectiveFrom || (parsed.data.effectiveTo && !effectiveTo)) return failure(t.finance.tax.validation.dateInvalid);
  if (effectiveTo && effectiveTo < effectiveFrom) return failure(t.finance.tax.validation.ruleDateOrder);
  if (!officialTanzaniaSource(parsed.data.sourceUrl)) return failure(t.finance.tax.validation.officialSourceRequired);
  const expectedBasis = { CIT: "TAXABLE_INCOME", VAT: "NET_VAT", WHT: "WHT_SERVICE", SDL: "GROSS_EMOLUMENTS" } as const;
  if (parsed.data.basis !== expectedBasis[parsed.data.taxType]) return failure(t.finance.tax.validation.basisMismatch);
  if (parsed.data.taxType === "WHT" && (!parsed.data.expectedResidence || parsed.data.final === parsed.data.creditable)) {
    return failure(t.finance.tax.validation.whtClassificationRequired);
  }

  let configuration: Prisma.InputJsonValue;
  if (parsed.data.taxType === "CIT") {
    configuration = {
      basis: "taxable_income", requiresConfiguredTaxYear: true, allowedResidence: ["MAINLAND_RESIDENT"],
      ...(parsed.data.miningLossFloor ? { allowsMiningLossFloor: true, miningLossFloorPercent: parsed.data.miningLossFloorPercent / 100 } : {}),
    };
  } else if (parsed.data.taxType === "VAT") {
    configuration = parsed.data.key === "vat_special_16"
      ? { basis: "net_vat", requiresVatRegistration: true, requiresDiscountSupplyEvidence: true, approvedElectronicPayment: true }
      : { basis: "net_vat", requiresVatRegistration: true };
  } else if (parsed.data.taxType === "WHT") {
    configuration = { basis: "wht_service", expectedResidence: parsed.data.expectedResidence, paymentCategory: "PROFESSIONAL_INDEPENDENT_SERVICES", final: parsed.data.final, creditable: parsed.data.creditable };
  } else {
    configuration = { basis: "gross_monthly_emoluments", minimumEmployees: parsed.data.minimumEmployees };
  }

  try {
    const created = await withSerializable(async (tx) => {
      if (parsed.data.key === "vat_special_16" && parsed.data.isActive) {
        const profile = asProfile(await tx.companyTaxProfile.findUnique({ where: { id: "company" } }));
        const c = profile.configuration ?? {};
        if (c.specialVatEligibilityNotice !== "string" || !c.specialVatEligibilityNotice.trim() || c.specialVatElectronicPayment !== true) {
          throw new Error(t.finance.tax.validation.specialVatConfigurationRequired);
        }
      }
      const existing = await tx.companyTaxRule.findMany({ where: { key: parsed.data.key } });
      let closeDate: Date | null = null;
      if (parsed.data.closePrevious) {
        const prior = [...existing].filter((row) => row.isActive && row.effectiveFrom < effectiveFrom && (!row.effectiveTo || row.effectiveTo >= effectiveFrom)).sort((a, b) => b.effectiveFrom.getTime() - a.effectiveFrom.getTime())[0];
        if (!prior) throw new Error(t.finance.tax.validation.noPreviousRule);
        closeDate = previousRuleEnd(effectiveFrom);
        if (prior.effectiveFrom > closeDate) throw new Error(t.finance.tax.validation.ruleDateOrder);
        await tx.companyTaxRule.update({ where: { id: prior.id }, data: { effectiveTo: closeDate } });
      }
      if (parsed.data.isActive) {
        const overlap = existing.some((row) => {
          if (!row.isActive || row.id === undefined || (parsed.data.closePrevious && closeDate && row.effectiveFrom < effectiveFrom && (!row.effectiveTo || row.effectiveTo >= effectiveFrom))) return false;
          return row.effectiveFrom <= (effectiveTo ?? new Date("9999-12-31")) && (!row.effectiveTo || row.effectiveTo >= effectiveFrom);
        });
        if (overlap) throw new Error(t.finance.tax.validation.ruleOverlap);
      }
      return tx.companyTaxRule.create({
        data: {
          key: parsed.data.key,
          taxType: parsed.data.taxType,
          label: parsed.data.label,
          effectiveFrom,
          effectiveTo,
          rate: String(parsed.data.ratePercent / 100),
          threshold: parsed.data.threshold === undefined ? null : String(money(parsed.data.threshold)),
          configuration,
          sourceTitle: parsed.data.sourceTitle,
          sourceUrl: parsed.data.sourceUrl,
          notes: parsed.data.notes || null,
          isActive: parsed.data.isActive,
          createdById: user.id,
        },
        select: { id: true },
      });
    });
    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: "finance.tax.rule.create",
      module: "finance",
      entityType: "CompanyTaxRule",
      entityId: created.id,
      description: `Created effective-dated ${parsed.data.taxType} rule ${parsed.data.key}`,
      newValue: { ...parsed.data, effectiveFrom: taxDateValue(effectiveFrom), effectiveTo: effectiveTo ? taxDateValue(effectiveTo) : null, configuration },
      ipAddress: await auditIp(),
    });
  } catch (error) {
    return failure(error instanceof Error ? error.message : t.finance.tax.validation.ruleFailed);
  }
  revalidateTax("/finance/tax/rules");
  redirect("/finance/tax/rules?saved=rule");
}
