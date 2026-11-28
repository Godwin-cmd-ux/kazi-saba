import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/badge";
import { ClearanceStatusCard } from "@/components/finance/clearance-status";
import { FlashToast } from "@/components/ui/flash-toast";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { formatDay, formatDayTime, formatTzs } from "@/lib/hr/format";
import { formatQty, saleNumber } from "@/lib/chemicals/format";
import { financeStatusKey } from "@/lib/finance/format";
import { sourceClearance } from "@/lib/finance/clearance";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.chemicals.sales.title };
}

function Detail({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-[13px] font-medium text-ink">{value || "—"}</dd>
    </div>
  );
}

export default async function SaleDetailPage({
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
  assertPageAccess(user, ["chemical.sales.view"]);

  const sale = await prisma.chemicalSale.findUnique({
    where: { id },
    include: {
      batch: {
        include: {
          chemical: { select: { code: true, name: true, baseUnit: true } },
          location: { select: { name: true } },
        },
      },
      createdBy: { select: { fullName: true } },
    },
  });
  if (!sale) notFound();
  const clearance = await sourceClearance(prisma, "chemical_sale", sale.id);

  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const unit = t.chemicals.units[sale.batch.chemical.baseUnit];

  return (
    <div className="mx-auto max-w-[900px] space-y-5">
      <ReportPrintHeader
        title={t.chemicals.sales.title}
        filters={[sale.customerName, saleNumber(sale.seq, sale.saleDate), t.finance.statuses[sale.status]]}
      />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.chemicals.eyebrow}
          title={sale.customerName}
          description={`${saleNumber(sale.seq, sale.saleDate)} · ${formatDay(sale.saleDate, localeKey)}`}
          backHref="/chemicals/sales"
          backLabel={t.chemicals.sales.backToList}
          actions={<PrintReportButton label={t.common.print} />}
        />
      </div>

      {query.saved === "created" ? <FlashToast>{t.chemicals.sales.created}</FlashToast> : null}

      <section className="card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
          <div>
            <h2 className="section-title">{t.chemicals.sales.number}</h2>
            <p className="mt-0.5 font-mono text-[11.5px] text-muted">
              {saleNumber(sale.seq, sale.saleDate)}
            </p>
          </div>
          <StatusBadge status={financeStatusKey(sale.status)} label={t.finance.statuses[sale.status]} />
        </div>
        <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-3 sm:p-6">
          <Detail label={t.chemicals.sales.date} value={formatDay(sale.saleDate, localeKey)} />
          <Detail label={t.chemicals.sales.customer} value={sale.customerName} />
          <Detail label={t.chemicals.sales.contact} value={sale.customerContact} />
          <Detail
            label={t.chemicals.sales.batch}
            value={
              <Link
                href={`/chemicals/batches/${sale.batch.id}`}
                className="font-mono hover:text-orange-700 hover:underline"
              >
                {sale.batch.batchNumber}
              </Link>
            }
          />
          <Detail label={t.chemicals.movements.chemical} value={`${sale.batch.chemical.code} · ${sale.batch.chemical.name}`} />
          <Detail label={t.chemicals.stock.location} value={sale.batch.location.name} />
          <Detail
            label={t.chemicals.sales.quantity}
            value={`${formatQty(sale.quantity, localeKey)} ${unit}`}
          />
          <Detail label={t.chemicals.sales.unitPrice} value={formatTzs(sale.unitPriceTzs)} />
          <Detail
            label={t.chemicals.sales.total}
            value={formatTzs(Number(sale.quantity) * Number(sale.unitPriceTzs))}
          />
          <Detail label={t.chemicals.movements.by} value={sale.createdBy.fullName} />
          <Detail label={t.chemicals.movements.date} value={formatDayTime(sale.createdAt, localeKey)} />
          <Detail label={t.chemicals.sales.notes} value={sale.notes} />
        </dl>
      </section>

      <ClearanceStatusCard
        t={t}
        locale={locale}
        canOpen={canDo(user, "finance.clearance.view")}
        clearance={clearance}
      />
    </div>
  );
}
