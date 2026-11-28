import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";

type PageHeaderProps = {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  backHref?: string;
  backLabel?: string;
};

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  backHref,
  backLabel,
}: PageHeaderProps) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        {backHref ? (
          <Link
            href={backHref}
            className="mb-2 inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-muted transition-colors hover:text-navy"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
            {backLabel}
          </Link>
        ) : null}
        {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
        <h1 className="mt-1.5 page-title">{title}</h1>
        {description ? (
          <p className="mt-1.5 max-w-3xl text-body text-muted">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

/** Screen header plus a dedicated, filter-aware browser report header. */
export function ReportPageHeader({
  printTitle,
  printLabel,
  printPeriod,
  printFilters,
  actions,
  ...props
}: PageHeaderProps & {
  printTitle: string;
  printLabel: string;
  printPeriod?: string;
  printFilters?: string[];
}) {
  return (
    <>
      <ReportPrintHeader title={printTitle} period={printPeriod} filters={printFilters} />
      <div className="print-hidden">
        <PageHeader
          {...props}
          actions={
            <>
              <PrintReportButton label={printLabel} />
              {actions}
            </>
          }
        />
      </div>
    </>
  );
}
