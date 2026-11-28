import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Badge, StatusBadge, type BadgeTone } from "@/components/ui/badge";
import { FlashToast } from "@/components/ui/flash-toast";
import { SafetyCloseForm } from "@/components/engineering/safety-close-form";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { formatDay, formatDayTime } from "@/lib/hr/format";
import { engineeringStatusKey, safetyNumber } from "@/lib/engineering/format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.engineering.safety.title };
}

const riskTones: Record<string, BadgeTone> = {
  LOW: "neutral",
  MEDIUM: "info",
  HIGH: "warning",
  CRITICAL: "danger",
};

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 whitespace-pre-line break-words text-[13px] font-medium text-ink">{value || "—"}</dd>
    </div>
  );
}

export default async function SafetyInspectionPage({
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
  assertPageAccess(user, ["engineering.safety.view"]);

  const inspection = await prisma.safetyInspection.findUnique({
    where: { id },
    include: {
      machine: { select: { id: true, code: true, name: true } },
      createdBy: { select: { fullName: true } },
      closedBy: { select: { fullName: true } },
    },
  });

  if (!inspection) notFound();

  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const savedMessage =
    query.saved === "created"
      ? t.engineering.safety.created
      : query.saved === "closed"
        ? t.engineering.safety.closed
        : null;
  const isClosed = inspection.status === "CLOSED";
  const canClose = !isClosed && canDo(user, "engineering.safety.close");

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <ReportPageHeader
        eyebrow={t.engineering.eyebrow}
        title={inspection.area}
        printTitle={`${t.engineering.safety.title} · ${inspection.area}`}
        printLabel={t.common.print}
        printPeriod={`${safetyNumber(inspection.seq, inspection.inspectionDate)} · ${formatDay(inspection.inspectionDate, localeKey)}`}
        printFilters={[
          `${t.engineering.safety.risk}: ${t.engineering.safety.risks[inspection.riskLevel]}`,
          `${t.engineering.safety.filterStatus}: ${t.engineering.safety.statuses[inspection.status]}`,
        ]}
        description={`${safetyNumber(inspection.seq, inspection.inspectionDate)} · ${formatDay(inspection.inspectionDate, localeKey)}`}
        backHref="/engineering/safety"
        backLabel={t.engineering.safety.backToList}
        actions={
          <StatusBadge
            status={engineeringStatusKey(inspection.status)}
            label={t.engineering.safety.statuses[inspection.status]}
          />
        }
      />

      {savedMessage ? <FlashToast>{savedMessage}</FlashToast> : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
              <div>
                <h2 className="section-title">{t.engineering.safety.number}</h2>
                <p className="mt-0.5 font-mono text-[11.5px] text-muted">
                  {safetyNumber(inspection.seq, inspection.inspectionDate)}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={riskTones[inspection.riskLevel] ?? "neutral"} dot>
                  {t.engineering.safety.risks[inspection.riskLevel]}
                </Badge>
                <Badge tone="neutral">{t.engineering.safety.types[inspection.inspectionType]}</Badge>
              </div>
            </div>
            <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
              <Detail label={t.engineering.safety.inspectionDate} value={formatDay(inspection.inspectionDate, localeKey)} />
              <Detail label={t.engineering.safety.risk} value={t.engineering.safety.risks[inspection.riskLevel]} />
              <Detail
                label={t.engineering.safety.machine}
                value={inspection.machine ? `${inspection.machine.code} · ${inspection.machine.name}` : null}
              />
              <Detail label={t.engineering.safety.type} value={t.engineering.safety.types[inspection.inspectionType]} />
              <Detail label={t.engineering.safety.recordedBy} value={inspection.createdBy?.fullName} />
            </dl>
          </section>

          <section className="card">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{t.engineering.safety.findings}</h2>
            </div>
            <div className="p-5 sm:p-6">
              <p className="whitespace-pre-line text-[13px] leading-6 text-ink">{inspection.findings}</p>
            </div>
          </section>

          <section className="card">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{t.engineering.safety.corrective}</h2>
            </div>
            <div className="p-5 sm:p-6">
              <p className="whitespace-pre-line text-[13px] leading-6 text-ink">
                {inspection.correctiveAction || "—"}
              </p>
            </div>
          </section>
        </div>

        <aside className="print-hidden space-y-5">
          <section className="card">
            <div className="border-b border-line px-5 py-4">
              <div className="flex items-center gap-2">
                {isClosed ? (
                  <ShieldCheck className="h-4 w-4 text-success" aria-hidden />
                ) : (
                  <ShieldAlert className="h-4 w-4 text-orange-600" aria-hidden />
                )}
                <h2 className="section-title">{t.engineering.safety.closeTitle}</h2>
              </div>
              <p className="mt-1 text-[12px] leading-5 text-muted">{t.engineering.safety.closeBody}</p>
            </div>
            <div className="space-y-4 p-5">
              {isClosed ? (
                <dl className="space-y-3">
                  <Detail label={t.engineering.safety.closedBy} value={inspection.closedBy?.fullName} />
                  <Detail
                    label={t.engineering.safety.closedOn}
                    value={inspection.closedAt ? formatDayTime(inspection.closedAt, localeKey) : null}
                  />
                </dl>
              ) : canClose ? (
                <SafetyCloseForm t={t} inspectionId={inspection.id} />
              ) : (
                <p className="text-[12.5px] text-muted">{t.engineering.validation.notAllowed}</p>
              )}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
