"use client";

import { ClipboardCheck } from "lucide-react";
import { StatusBadge } from "@/components/ui/badge";
import type { Dictionary } from "@/i18n";
import { formatDayTime } from "@/lib/hr/format";
import { clearanceStatusKey } from "@/lib/finance/clearance";

/** The clearance attached to a locally held record (names are not mirrored). */
export function LocalClearanceCard({
  t,
  locale,
  status,
  requestedAt,
  decidedAt,
  decisionNote,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  status: "PENDING" | "CLEARED" | "REJECTED";
  requestedAt: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
}) {
  const x = t.finance.clearance;
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  return (
    <section className="card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
        <div className="flex items-center gap-2">
          <ClipboardCheck className="h-4 w-4 text-navy" aria-hidden />
          <h2 className="section-title">{x.title}</h2>
        </div>
        <StatusBadge status={clearanceStatusKey(status)} label={x.statuses[status]} />
      </div>
      <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
        <div>
          <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">
            {x.requestedAt}
          </dt>
          <dd className="mt-1 text-[13px] font-medium text-ink">
            {requestedAt ? formatDayTime(requestedAt, localeKey) : "—"}
          </dd>
        </div>
        {decidedAt ? (
          <div>
            <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">
              {x.decidedBy}
            </dt>
            <dd className="mt-1 text-[13px] font-medium text-ink">
              {formatDayTime(decidedAt, localeKey)}
            </dd>
          </div>
        ) : null}
        {decisionNote ? (
          <div className="sm:col-span-2">
            <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">
              {x.decisionNote}
            </dt>
            <dd className="mt-1 whitespace-pre-line text-[13px] text-ink">{decisionNote}</dd>
          </div>
        ) : null}
      </dl>
    </section>
  );
}
