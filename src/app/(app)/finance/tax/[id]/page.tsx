import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/badge";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { FlashToast } from "@/components/ui/flash-toast";
import { TaxAssessmentForm, TaxPaymentForm } from "@/components/finance/tax-workflow-forms";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { formatDay, formatDayTime, formatTzs } from "@/lib/hr/format";
import { toAmount } from "@/lib/finance/format";
import {
  calculationOutstanding,
  companyTaxReference,
  taxDateValue,
  taxStatusKey,
} from "@/lib/finance/tax";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.finance.tax.historyTitle };
}

function objectValue(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function stringValue(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 whitespace-pre-line break-words text-[13px] font-medium text-ink">{value || "—"}</dd>
    </div>
  );
}

function JsonSnapshot({ title, value }: { title: string; value: unknown }) {
  return (
    <section className="card min-w-0">
      <div className="border-b border-line px-5 py-4">
        <h2 className="section-title">{title}</h2>
      </div>
      <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-all p-5 font-mono text-[10.5px] leading-5 text-ink print:max-h-none print:overflow-visible sm:p-6">
        {JSON.stringify(value, null, 2)}
      </pre>
    </section>
  );
}

export default async function CompanyTaxCalculationPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const [{ t, locale }, user, { id }, query] = await Promise.all([
    getDictionary(),
    requireUser(),
    params,
    searchParams,
  ]);
  assertPageAccess(user, ["finance.tax.view"]);

  const calculation = await prisma.companyTaxCalculation.findUnique({
    where: { id },
    include: {
      createdBy: { select: { fullName: true } },
      updatedBy: { select: { fullName: true } },
    },
  });
  if (!calculation) notFound();
  const history = await prisma.auditLog.findMany({
    where: { entityType: "CompanyTaxCalculation", entityId: calculation.id },
    orderBy: { createdAt: "asc" },
    include: { actor: { select: { fullName: true } } },
  });
  const copy = t.finance.tax;
  const reference = companyTaxReference(calculation.createdAt, calculation.seq);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const snapshot = objectValue(calculation.ruleSnapshot);
  const rule = objectValue(snapshot.rule);
  const institution = objectValue(snapshot.profile);
  const derived = objectValue(snapshot.derived);
  const sourceUrl = stringValue(rule.sourceUrl);
  const assumptions = Array.isArray(snapshot.assumptions) ? snapshot.assumptions.filter((item): item is string => typeof item === "string") : [];
  const paid = toAmount(calculation.paidAmount);
  const assessed = calculation.assessedAmount === null ? null : toAmount(calculation.assessedAmount);
  const outstanding = calculationOutstanding(assessed, paid);
  const canAssess = canDo(user, "finance.tax.assess");
  const savedMessages: Record<string, string | undefined> = {
    estimated: copy.saved.estimated,
    assessed: copy.saved.assessed,
    payment: copy.saved.payment,
    paid: copy.saved.paid,
  };
  const savedMessage = query.saved ? savedMessages[query.saved] : undefined;
  const statusNote = calculation.status === "PAID"
    ? copy.paidNote
    : calculation.status === "ASSESSED"
      ? outstanding > 0.005 ? copy.partialPaymentNote : copy.assessedNote
      : copy.estimateNote;

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPrintHeader
        title={`${copy.title} · ${reference}`}
        period={`${copy.periodStart}: ${taxDateValue(calculation.periodStart)} — ${copy.periodEnd}: ${taxDateValue(calculation.periodEnd)}`}
        filters={[copy.types[calculation.taxType as keyof typeof copy.types] ?? calculation.taxType, copy.statuses[calculation.status]]}
      />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.finance.eyebrow}
          title={reference}
          description={`${copy.types[calculation.taxType as keyof typeof copy.types] ?? calculation.taxType} · ${formatDay(calculation.periodStart, localeKey)} — ${formatDay(calculation.periodEnd, localeKey)}`}
          backHref="/finance/tax"
          backLabel={copy.history}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={taxStatusKey(calculation.status)} label={copy.statuses[calculation.status]} />
              <PrintReportButton label={t.common.print} />
            </div>
          }
        />
      </div>

      {savedMessage ? <FlashToast>{savedMessage}</FlashToast> : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: copy.estimatedAmount, value: toAmount(calculation.estimatedAmount), tone: "text-navy" },
          { label: copy.assessedAmount, value: assessed, tone: "text-navy" },
          { label: copy.paidAmount, value: paid, tone: "text-success" },
          { label: copy.balance, value: outstanding, tone: outstanding > 0.005 ? "text-danger" : "text-navy" },
        ].map((item) => (
          <section key={item.label} className="card p-4 sm:p-5">
            <p className="text-[12px] font-medium text-muted">{item.label}</p>
            <p className={`mt-1.5 text-[20px] font-bold leading-none tabular-nums ${item.tone}`}>{item.value === null ? "—" : formatTzs(item.value)}</p>
          </section>
        ))}
      </div>

      <div className="rounded-xl border border-navy-100 bg-navy-50/50 p-4 text-[12.5px] leading-5 text-muted">{statusNote}</div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <section className="card">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{t.finance.common.details}</h2>
            </div>
            <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
              <Detail label={copy.reference} value={<span className="font-mono text-[12px]">{reference}</span>} />
              <Detail label={copy.taxType} value={copy.types[calculation.taxType as keyof typeof copy.types] ?? calculation.taxType} />
              <Detail label={copy.periodStart} value={formatDay(calculation.periodStart, localeKey)} />
              <Detail label={copy.periodEnd} value={formatDay(calculation.periodEnd, localeKey)} />
              <Detail label={copy.baseAmount} value={formatTzs(calculation.baseAmount)} />
              <Detail label={copy.taxableAmount} value={formatTzs(calculation.taxableAmount)} />
              <Detail label={copy.rate} value={`${(toAmount(calculation.rate) * 100).toLocaleString("en-GB")}%`} />
              <Detail label={copy.ruleKey} value={stringValue(rule.key) || calculation.ruleId || "—"} />
              <Detail label={copy.createdBy} value={calculation.createdBy.fullName} />
              <Detail label={copy.createdAt} value={formatDayTime(calculation.createdAt, localeKey)} />
              <Detail label={copy.updatedAt} value={`${calculation.updatedBy?.fullName ?? calculation.createdBy.fullName} · ${formatDayTime(calculation.updatedAt, localeKey)}`} />
              {calculation.paidAt ? <Detail label={copy.paidAt} value={formatDay(calculation.paidAt, localeKey)} /> : null}
              {calculation.notes ? <Detail label={t.finance.common.notes} value={calculation.notes} /> : null}
            </dl>
          </section>

          <section className="card">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{copy.sourceAndAssumptions}</h2>
            </div>
            <div className="space-y-4 p-5 text-[12.5px] leading-5 text-muted sm:p-6">
              {sourceUrl ? (
                <a href={sourceUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-orange-700 hover:underline">
                  {stringValue(rule.sourceTitle) || copy.source} <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                </a>
              ) : <p>{copy.source}: —</p>}
              <p>{stringValue(rule.notes)}</p>
              <p>{copy.dueDates}</p>
              <p>{copy.specialRulesNote}</p>
              <div>
                <h3 className="font-semibold text-ink">{copy.assumptions}</h3>
                <ul className="mt-2 list-disc space-y-1 pl-5">
                  {assumptions.map((assumption) => (
                    <li key={assumption}>{copy.assumptionLabels[assumption as keyof typeof copy.assumptionLabels] ?? assumption}</li>
                  ))}
                </ul>
              </div>
              <p>{copy.verifiedOn}: {stringValue(snapshot.verifiedOn)} · {copy.engineVersion}: {String(snapshot.engineVersion ?? "—")}</p>
            </div>
          </section>

          <div className="grid gap-5 xl:grid-cols-2">
            <JsonSnapshot title={copy.inputSnapshot} value={calculation.inputs} />
            <JsonSnapshot title={copy.derivedSnapshot} value={derived} />
            <JsonSnapshot title={copy.institutionSnapshot} value={institution} />
            <JsonSnapshot title={copy.ruleSnapshot} value={rule} />
          </div>

          <section className="card overflow-hidden">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{copy.historyTitle}</h2>
              <p className="mt-1 text-[12px] text-muted">{copy.historyBody}</p>
            </div>
            {history.length === 0 ? (
              <p className="px-5 py-8 text-center text-[12.5px] text-muted">—</p>
            ) : (
              <Table minWidth="min-w-[900px]">
                <thead>
                  <tr>
                    <Th>{t.finance.common.date}</Th>
                    <Th>{t.finance.common.createdBy}</Th>
                    <Th>{t.common.actions}</Th>
                    <Th>{t.finance.common.description}</Th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((event) => (
                    <Tr key={event.id}>
                      <Td className="whitespace-nowrap text-muted">{formatDayTime(event.createdAt, localeKey)}</Td>
                      <Td className="whitespace-nowrap">{event.actor?.fullName ?? event.actorEmail}</Td>
                      <Td className="font-mono text-[10.5px] text-muted">{event.action}</Td>
                      <Td>
                        <p>{event.description}</p>
                        {event.newValue ? <pre className="mt-2 whitespace-pre-wrap break-all rounded-lg bg-canvas p-2 font-mono text-[10px] leading-4 text-muted">{JSON.stringify(event.newValue, null, 2)}</pre> : null}
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
          </section>
        </div>

        <aside className="space-y-5 print-hidden">
          {calculation.status === "ESTIMATED" && canAssess ? (
            <section className="card p-5">
              <h2 className="section-title">{copy.assessmentTitle}</h2>
              <p className="mb-4 mt-1 text-[12px] leading-5 text-muted">{copy.assessmentBody}</p>
              <TaxAssessmentForm t={t} calculationId={calculation.id} />
            </section>
          ) : null}
          {calculation.status === "ASSESSED" && outstanding > 0.005 && canAssess ? (
            <section className="card p-5">
              <h2 className="section-title">{copy.paymentTitle}</h2>
              <p className="mb-4 mt-1 text-[12px] leading-5 text-muted">{copy.paymentBody}</p>
              <TaxPaymentForm t={t} calculationId={calculation.id} outstanding={outstanding} />
            </section>
          ) : null}
          {!canAssess && ["ESTIMATED", "ASSESSED"].includes(calculation.status) ? (
            <section className="card p-5 text-[12.5px] text-muted">{copy.validation.notAllowed}</section>
          ) : null}
          <Link href="/finance/tax" className="card flex items-center justify-between px-5 py-3.5 text-[12.5px] font-semibold text-navy hover:border-navy-200">
            {copy.history}
          </Link>
        </aside>
      </div>
    </div>
  );
}
