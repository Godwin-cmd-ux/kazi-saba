import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { BookOpenCheck } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Select } from "@/components/ui/field";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClasses } from "@/components/ui/button";
import { FlashToast } from "@/components/ui/flash-toast";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import { TaxRuleForm } from "@/components/finance/tax-workflow-forms";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { formatDay, formatTzs } from "@/lib/hr/format";
import { toAmount } from "@/lib/finance/format";
import { COMPANY_TAX_TYPES, taxDateValue } from "@/lib/finance/tax";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.finance.tax.rulesTitle };
}

const RULE_STATES = ["active", "inactive"] as const;

function configuration(value: Prisma.JsonValue): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export default async function CompanyTaxRulesPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; state?: string; print?: string; saved?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["finance.tax.view"]);

  const copy = t.finance.tax;
  const typeParam = COMPANY_TAX_TYPES.includes(params.type as (typeof COMPANY_TAX_TYPES)[number])
    ? (params.type as (typeof COMPANY_TAX_TYPES)[number])
    : undefined;
  const stateParam = RULE_STATES.includes(params.state as (typeof RULE_STATES)[number])
    ? (params.state as (typeof RULE_STATES)[number])
    : undefined;
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const where: Prisma.CompanyTaxRuleWhereInput = {
    ...(typeParam ? { taxType: typeParam } : {}),
    ...(stateParam ? { isActive: stateParam === "active" } : {}),
  };
  const [rules, canConfigure] = await Promise.all([
    prisma.companyTaxRule.findMany({
      where,
      include: { createdBy: { select: { fullName: true } } },
      orderBy: [{ taxType: "asc" }, { key: "asc" }, { effectiveFrom: "desc" }],
      take: params.print === "1" ? undefined : 200,
    }),
    Promise.resolve(canDo(user, "finance.tax.configure")),
  ]);
  const filters = [
    ...(typeParam ? [`${copy.taxType}: ${copy.types[typeParam]}`] : []),
    ...(stateParam ? [stateParam === "active" ? copy.active : copy.inactive] : []),
  ];

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPrintHeader title={copy.rulesTitle} filters={filters} />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.finance.eyebrow}
          title={copy.rulesTitle}
          description={copy.rulesBody}
          backHref="/finance/tax"
          backLabel={copy.title}
          actions={<PrintReportButton label={t.common.print} />}
        />
      </div>

      {params.saved === "rule" ? <FlashToast>{copy.saved.rule}</FlashToast> : null}

      <form method="get" className="card print-hidden flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5">
        <Select name="type" defaultValue={typeParam ?? ""} className="sm:w-64" aria-label={copy.taxType}>
          <option value="">{copy.allTypes}</option>
          {COMPANY_TAX_TYPES.map((type) => <option key={type} value={type}>{copy.types[type]}</option>)}
        </Select>
        <Select name="state" defaultValue={stateParam ?? ""} className="sm:w-48" aria-label={t.finance.common.status}>
          <option value="">{t.common.all}</option>
          <option value="active">{copy.active}</option>
          <option value="inactive">{copy.inactive}</option>
        </Select>
        <div className="flex gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>{t.common.apply}</button>
          <Link href="/finance/tax/rules" className={buttonClasses({ variant: "secondary" })}>{t.common.clear}</Link>
        </div>
      </form>

      <section className="card overflow-hidden">
        {rules.length === 0 ? (
          <EmptyState icon={BookOpenCheck} title={copy.noRules} />
        ) : (
          <Table minWidth="min-w-[1080px]">
            <thead>
              <tr>
                <Th>{copy.ruleKey}</Th>
                <Th>{copy.taxType}</Th>
                <Th>{copy.ruleLabel}</Th>
                <Th>{copy.effectiveFrom} — {copy.effectiveTo}</Th>
                <Th align="right">{copy.rate}</Th>
                <Th align="right">{copy.threshold}</Th>
                <Th>{copy.source}</Th>
                <Th>{t.finance.common.status}</Th>
              </tr>
            </thead>
            <tbody>
              {rules.map((rule) => {
                const settings = configuration(rule.configuration);
                return (
                  <Tr key={rule.id}>
                    <Td className="font-mono text-[11px] font-semibold text-navy">{rule.key}</Td>
                    <Td className="whitespace-nowrap">{copy.types[rule.taxType as keyof typeof copy.types] ?? rule.taxType}</Td>
                    <Td>
                      <p className="font-medium text-ink">{rule.label}</p>
                      <p className="mt-0.5 text-[11px] text-muted">{rule.createdBy?.fullName ?? "—"}</p>
                      {rule.taxType === "SDL" ? <p className="mt-0.5 text-[11px] text-muted">{copy.minimumEmployees}: {String(settings.minimumEmployees ?? "—")}</p> : null}
                      {rule.taxType === "WHT" ? <p className="mt-0.5 text-[11px] text-muted">{String(settings.expectedResidence ?? "—")} · {settings.final === true ? copy.final : copy.creditable}</p> : null}
                    </Td>
                    <Td className="whitespace-nowrap text-muted">{taxDateValue(rule.effectiveFrom)} — {rule.effectiveTo ? taxDateValue(rule.effectiveTo) : "open"}</Td>
                    <Td align="right" className="font-semibold tabular-nums">{(toAmount(rule.rate) * 100).toLocaleString("en-GB")}%</Td>
                    <Td align="right" className="tabular-nums">{rule.threshold === null ? "—" : formatTzs(rule.threshold)}</Td>
                    <Td>
                      <a href={rule.sourceUrl} target="_blank" rel="noreferrer" className="font-semibold text-orange-700 hover:underline">{rule.sourceTitle}</a>
                      {rule.notes ? <p className="mt-1 max-w-xs text-[11px] leading-4 text-muted">{rule.notes}</p> : null}
                    </Td>
                    <Td>
                      <StatusBadge status={rule.isActive ? "active" : "inactive"} label={rule.isActive ? copy.active : copy.inactive} />
                      <p className="mt-1 text-[10.5px] text-muted">{formatDay(rule.createdAt, localeKey)}</p>
                    </Td>
                  </Tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </section>

      {canConfigure ? (
        <section className="space-y-4 print-hidden">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="section-title">{copy.newRuleTitle}</h2>
              <p className="mt-1 text-[12px] text-muted">{copy.newRuleBody}</p>
            </div>
            <Badge tone="warning">{copy.sourceAndAssumptions}</Badge>
          </div>
          <TaxRuleForm t={t} />
        </section>
      ) : null}
    </div>
  );
}
