import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { TaxCalculationForm, type TaxRuleOption } from "@/components/finance/tax-calculation-form";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";
import { todayUtc } from "@/lib/hr/format";
import {
  COMPANY_TAX_TYPES,
  selectEffectiveRule,
  taxDateValue,
  taxProfileMissing,
  type CompanyTaxProfile,
  type CompanyTaxType,
  type EffectiveTaxRule,
} from "@/lib/finance/tax";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.finance.tax.newTitle };
}

function profileValue(row: {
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
    configuration: row?.configuration && typeof row.configuration === "object" && !Array.isArray(row.configuration)
      ? row.configuration as Record<string, unknown>
      : {},
  };
}

function ruleValue(row: {
  id: string;
  key: string;
  taxType: string;
  label: string;
  rate: { toString(): string };
  threshold: { toString(): string } | null;
  configuration: unknown;
  effectiveFrom: Date;
  effectiveTo: Date | null;
  sourceTitle: string;
  sourceUrl: string;
  notes: string | null;
  isActive: boolean;
}): EffectiveTaxRule {
  return {
    ...row,
    rate: Number(row.rate),
    threshold: row.threshold === null ? null : Number(row.threshold),
    configuration: row.configuration && typeof row.configuration === "object" && !Array.isArray(row.configuration)
      ? row.configuration as Record<string, unknown>
      : {},
  };
}

export default async function NewCompanyTaxCalculationPage() {
  const [{ t }, user] = await Promise.all([getDictionary(), requireUser()]);
  assertPageAccess(user, ["finance.tax.create"]);

  const [ruleRows, profileRow] = await Promise.all([
    prisma.companyTaxRule.findMany({
      where: { isActive: true },
      orderBy: [{ taxType: "asc" }, { effectiveFrom: "desc" }],
    }),
    prisma.companyTaxProfile.findUnique({ where: { id: "company" } }),
  ]);
  const profile = profileValue(profileRow);
  const rules = ruleRows.map(ruleValue);
  const today = todayUtc();
  const startMonth = profile.taxYearStartMonth ?? 1;
  const citYear = today.getUTCMonth() + 1 < startMonth ? today.getUTCFullYear() - 1 : today.getUTCFullYear();
  const citStart = new Date(Date.UTC(citYear, startMonth - 1, 1));
  const citEnd = new Date(Date.UTC(citYear + 1, startMonth - 1, 0));
  const monthStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
  const monthEnd = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 0));
  const periods = Object.fromEntries(COMPANY_TAX_TYPES.map((type) => [
    type,
    type === "CIT"
      ? { start: taxDateValue(citStart), end: taxDateValue(citEnd) }
      : { start: taxDateValue(monthStart), end: taxDateValue(monthEnd) },
  ])) as Record<CompanyTaxType, { start: string; end: string }>;
  const options = Object.fromEntries(COMPANY_TAX_TYPES.map((type) => {
    const period = { periodStart: new Date(`${periods[type].start}T00:00:00.000Z`), periodEnd: new Date(`${periods[type].end}T00:00:00.000Z`) };
    const matching = rules.filter((rule) => {
      if (rule.taxType !== type) return false;
      const selection = selectEffectiveRule(rules, type, period, rule.key);
      return selection.ok && selection.rule.id === rule.id;
    });
    return [type, matching.map((rule): TaxRuleOption => ({
      key: rule.key,
      label: rule.label,
      rate: rule.rate,
      effectiveFrom: taxDateValue(rule.effectiveFrom),
      effectiveTo: rule.effectiveTo ? taxDateValue(rule.effectiveTo) : null,
      sourceTitle: rule.sourceTitle,
      sourceUrl: rule.sourceUrl,
      notes: rule.notes ?? null,
      configuration: rule.configuration ?? {},
      missing: taxProfileMissing(profile, type, rule.key),
    }))];
  })) as Record<CompanyTaxType, TaxRuleOption[]>;

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <PageHeader
        eyebrow={t.finance.eyebrow}
        title={t.finance.tax.newTitle}
        description={t.finance.tax.newBody}
        backHref="/finance/tax"
        backLabel={t.finance.tax.title}
      />
      <TaxCalculationForm t={t} rules={options} periods={periods} />
    </div>
  );
}
