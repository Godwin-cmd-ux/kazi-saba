import Link from "next/link";
import { ClipboardCheck } from "lucide-react";
import type { Dictionary } from "@/i18n";
import { StatusBadge } from "@/components/ui/badge";
import { formatDayTime } from "@/lib/hr/format";
import { clearanceStatusKey } from "@/lib/finance/clearance";

type ClearanceStatusProps = {
  t: Dictionary;
  locale: string;
  canOpen: boolean;
  clearance: {
    id: string;
    seq: number;
    status: "PENDING" | "CLEARED" | "REJECTED";
    requestedAt: Date;
    requestedBy: { fullName: string };
    decidedAt: Date | null;
    decidedBy: { fullName: string } | null;
    decisionNote: string | null;
    events: {
      id: string;
      action: string;
      note: string | null;
      createdAt: Date;
      actor: { fullName: string };
    }[];
  } | null;
};

export function ClearanceStatusCard({ t, locale, canOpen, clearance }: ClearanceStatusProps) {
  if (!clearance) return null;
  const x = t.finance.clearance;
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  return (
    <section className="card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
        <div className="flex items-center gap-2">
          <ClipboardCheck className="h-4 w-4 text-navy" aria-hidden />
          <h2 className="section-title">{x.title}</h2>
        </div>
        <StatusBadge status={clearanceStatusKey(clearance.status)} label={x.statuses[clearance.status]} />
      </div>
      <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
        <div>
          <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{x.number}</dt>
          <dd className="mt-1 font-mono text-[12px] font-medium text-ink">FC-{String(clearance.seq).padStart(5, "0")}</dd>
        </div>
        <div>
          <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{x.requestedBy}</dt>
          <dd className="mt-1 text-[13px] font-medium text-ink">{clearance.requestedBy.fullName}</dd>
        </div>
        <div>
          <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{x.requestedAt}</dt>
          <dd className="mt-1 text-[13px] font-medium text-ink">{formatDayTime(clearance.requestedAt, localeKey)}</dd>
        </div>
        {clearance.decidedBy && clearance.decidedAt ? (
          <div>
            <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{x.decidedBy}</dt>
            <dd className="mt-1 text-[13px] font-medium text-ink">{clearance.decidedBy.fullName} · {formatDayTime(clearance.decidedAt, localeKey)}</dd>
          </div>
        ) : null}
        {clearance.decisionNote ? (
          <div className="sm:col-span-2">
            <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{x.decisionNote}</dt>
            <dd className="mt-1 whitespace-pre-line text-[13px] text-ink">{clearance.decisionNote}</dd>
          </div>
        ) : null}
      </dl>
      <div className="border-t border-line px-5 py-4 sm:px-6">
        <h3 className="text-[11px] font-medium uppercase tracking-wide text-muted">{x.history}</h3>
        <ol className="mt-3 space-y-3">
          {clearance.events.map((event) => (
            <li key={event.id} className="flex gap-3">
              <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-navy-300" aria-hidden />
              <div className="min-w-0">
                <p className="text-[12.5px] font-semibold text-ink">{event.action.replaceAll("_", " ")}</p>
                <p className="mt-0.5 text-[11.5px] text-muted">{event.actor.fullName} · {formatDayTime(event.createdAt, localeKey)}</p>
                {event.note ? <p className="mt-1 whitespace-pre-line text-[12px] text-ink">{event.note}</p> : null}
              </div>
            </li>
          ))}
        </ol>
      </div>
      {canOpen ? (
        <div className="border-t border-line px-5 py-3.5 sm:px-6">
          <Link href={`/finance/clearance/${clearance.id}`} className="text-[12.5px] font-semibold text-navy hover:underline">
            {t.common.open}
          </Link>
        </div>
      ) : null}
    </section>
  );
}
