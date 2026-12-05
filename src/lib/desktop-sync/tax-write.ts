import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import type { SessionUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/rbac";
import { hasDepartmentAccess } from "@/lib/hr/access";
import { roundMoney } from "@/lib/finance/format";
import {
  buildTaxSnapshot,
  calculateCompanyTax,
  calculationOutstanding,
  COMPANY_TAX_CHECK_KEYS,
  COMPANY_TAX_INPUT_KEYS,
  COMPANY_TAX_TEXT_KEYS,
  COMPANY_TAX_TYPES,
  isOfficialTanzaniaSource,
  parseTaxDate,
  selectEffectiveRule,
  type CompanyTaxProfile,
  type CompanyTaxType,
  type EffectiveTaxRule,
} from "@/lib/finance/tax";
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

function asRule(row: {
  id: string;
  key: string;
  taxType: string;
  label: string;
  effectiveFrom: Date;
  effectiveTo: Date | null;
  rate: unknown;
  threshold: unknown;
  configuration: unknown;
  sourceTitle: string;
  sourceUrl: string;
  notes: string | null;
  isActive: boolean;
}): EffectiveTaxRule {
  return {
    ...row,
    taxType: row.taxType,
    rate: Number(row.rate),
    threshold: row.threshold === null || row.threshold === undefined ? null : Number(row.threshold),
    configuration:
      row.configuration && typeof row.configuration === "object" && !Array.isArray(row.configuration)
        ? (row.configuration as Record<string, unknown>)
        : {},
  };
}

function asProfile(row: {
  id: string;
  legalName: string | null;
  tin: string | null;
  jurisdiction: string;
  taxYearStartMonth: number | null;
  configuration: unknown;
} | null): CompanyTaxProfile {
  return {
    id: row?.id ?? "company",
    legalName: row?.legalName,
    tin: row?.tin,
    jurisdiction: row?.jurisdiction ?? "TANZANIA_MAINLAND",
    taxYearStartMonth: row?.taxYearStartMonth,
    configuration:
      row?.configuration && typeof row.configuration === "object" && !Array.isArray(row.configuration)
        ? (row.configuration as Record<string, unknown>)
        : {},
  };
}

function taxTypeValue(value: unknown): CompanyTaxType | null {
  return typeof value === "string" && (COMPANY_TAX_TYPES as readonly string[]).includes(value)
    ? (value as CompanyTaxType)
    : null;
}

function dateValue(value: unknown): string | null {
  const raw = text(value).slice(0, 10);
  return parseTaxDate(raw) ? raw : null;
}

function calculationInputs(
  raw: unknown,
  periods: { periodStart: string; periodEnd: string },
): Record<string, unknown> {
  const source = raw && typeof raw === "object" && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {};
  const inputs: Record<string, unknown> = {
    periodStart: periods.periodStart,
    periodEnd: periods.periodEnd,
    salesIncludeVat: source.salesIncludeVat === true,
  };
  for (const key of COMPANY_TAX_INPUT_KEYS) {
    const value = source[key];
    if (value === undefined || value === null || value === "") continue;
    const parsed = Number(value);
    if (Number.isFinite(parsed)) inputs[key] = parsed;
  }
  for (const key of COMPANY_TAX_CHECK_KEYS) inputs[key] = source[key] === true;
  for (const key of COMPANY_TAX_TEXT_KEYS) inputs[key] = text(source[key]);
  return inputs;
}

/**
 * A desktop estimate: the client valued the estimate from its mirrored rule and
 * profile so the register can show it offline. The server does not trust those
 * figures — it re-runs its own engine against the current rule and profile, and
 * only the server's amounts and snapshot are stored.
 */
async function applyCompanyTaxCreation(
  user: SessionUser,
  operation: DesktopOperation,
): Promise<DesktopOperationResult> {
  const payload = (operation.payload ?? {}) as Record<string, unknown>;
  const taxType = taxTypeValue(payload.taxType);
  if (!taxType) return rejected(operation, "VALIDATION", "Choose a valid company tax type.");
  const ruleKey = text(payload.ruleKey);
  if (ruleKey.length < 2 || ruleKey.length > 100) {
    return rejected(operation, "VALIDATION", "Choose a valid tax rule.");
  }
  const periodStartText = dateValue(payload.periodStart);
  const periodEndText = dateValue(payload.periodEnd);
  if (!periodStartText || !periodEndText) {
    return rejected(operation, "VALIDATION", "Enter a valid calculation period.");
  }
  const periodStart = new Date(`${periodStartText}T00:00:00.000Z`);
  const periodEnd = new Date(`${periodEndText}T00:00:00.000Z`);
  const notes = text(payload.notes).slice(0, 2000) || null;

  try {
    const [rows, profileRow] = await Promise.all([
      prisma.companyTaxRule.findMany({ where: { key: ruleKey, taxType } }),
      prisma.companyTaxProfile.findUnique({ where: { id: "company" } }),
    ]);
    const selection = selectEffectiveRule(
      rows.map(asRule),
      taxType,
      { periodStart, periodEnd },
      ruleKey,
    );
    if (!selection.ok) return rejected(operation, "RULE_NOT_APPLICABLE", selection.message);
    if (!isOfficialTanzaniaSource(selection.rule.sourceUrl)) {
      return rejected(
        operation,
        "RULE_SOURCE_REJECTED",
        "The selected rule is not backed by an official TRA source.",
      );
    }
    const profile = asProfile(profileRow);
    const inputs = calculationInputs(payload.inputs, {
      periodStart: periodStartText,
      periodEnd: periodEndText,
    });
    const calculation = calculateCompanyTax(taxType, selection.rule, profile, inputs);
    const snapshot = buildTaxSnapshot(selection.rule, profile, calculation);

    const duplicate = await prisma.companyTaxCalculation.findFirst({
      where: {
        taxType,
        periodStart,
        periodEnd,
        ruleId: selection.rule.id ?? null,
      },
      select: { id: true },
    });
    if (duplicate) {
      return rejected(
        operation,
        "DUPLICATE_CALCULATION",
        "An estimate for this period and rule already exists.",
      );
    }

    const created = await prisma.companyTaxCalculation.create({
      data: {
        id: operation.recordId,
        taxType,
        periodStart,
        periodEnd,
        status: "ESTIMATED",
        baseAmount: String(calculation.baseAmount),
        deductions: String(calculation.deductions),
        adjustments: String(calculation.adjustments),
        taxableAmount: String(calculation.taxableAmount),
        rate: String(calculation.rate),
        estimatedAmount: String(calculation.estimatedAmount),
        ruleId: selection.rule.id ?? null,
        ruleSnapshot: snapshot.ruleSnapshot as never,
        inputs: snapshot.inputs as never,
        notes,
        createdById: user.id,
      },
      select: { id: true },
    });

    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: "finance.tax.estimate",
      module: "finance",
      entityType: "CompanyTaxCalculation",
      entityId: created.id,
      description: `Created ${taxType} estimate for ${periodStartText} to ${periodEndText} from desktop synchronization`,
      newValue: snapshot as never,
    });

    return { id: operation.id, status: "applied", record: await readable(user, created.id) };
  } catch (error) {
    console.error("[desktop-sync] company tax creation failed", error);
    return rejected(
      operation,
      "CALCULATION_FAILED",
      error instanceof Error ? error.message : "The estimate could not be calculated.",
    );
  }
}

/**
 * Company tax keeps its own rules: the estimate is calculated by the server's
 * engine from the rule in force (a desktop estimate is recomputed, never
 * trusted), and the desktop may only record the two external facts afterwards:
 * what TRA assessed and what was paid.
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
  if (operation.type === "DELETE") {
    return rejected(operation, "UNSUPPORTED_OPERATION", "Tax calculations are not deleted from the desktop.");
  }
  if (operation.type === "CREATE") {
    if (!hasPermission(user, "finance.tax.create")) {
      return rejected(operation, "FORBIDDEN", "You are not allowed to create tax estimates.");
    }
    return applyCompanyTaxCreation(user, operation);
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
