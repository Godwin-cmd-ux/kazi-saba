import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, FlaskConical, ShieldCheck } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/badge";
import { FlashToast } from "@/components/ui/flash-toast";
import { VerifyOutputForm } from "@/components/engineering/verify-output-form";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { formatDay, formatDayTime } from "@/lib/hr/format";
import {
  elutionNumber,
  engineeringStatusKey,
  formatElutionDateTime,
  formatGrams,
  formatHours,
} from "@/lib/engineering/format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.engineering.elution.title };
}

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-[13px] font-medium text-ink">{value || "—"}</dd>
    </div>
  );
}

export default async function ElutionJobPage({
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
  assertPageAccess(user, ["engineering.elution.view"]);

  const job = await prisma.elutionJob.findUnique({
    where: { id },
    include: {
      machine: true,
      responsibleEmployee: { select: { fullName: true } },
      createdBy: { select: { fullName: true } },
      verifiedBy: { select: { fullName: true } },
    },
  });

  if (!job) notFound();

  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const savedMessage =
    query.saved === "created"
      ? t.engineering.elution.created
      : query.saved === "verified"
        ? t.engineering.elution.verified
        : null;
  const isVerified = job.status === "VERIFIED";
  const canVerify = !isVerified && canDo(user, "engineering.elution.verify");

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <ReportPageHeader
        eyebrow={t.engineering.eyebrow}
        title={job.customerName}
        printTitle={`${t.engineering.elution.title} · ${job.customerName}`}
        printLabel={t.common.print}
        printPeriod={`${elutionNumber(job.seq, job.jobDate)} · ${formatDay(job.jobDate, localeKey)}`}
        printFilters={[`${t.engineering.elution.status}: ${t.engineering.elution.statuses[job.status]}`]}
        description={`${elutionNumber(job.seq, job.jobDate)} · ${job.machine.code} · ${formatDay(job.jobDate, localeKey)}`}
        backHref="/engineering/elution"
        backLabel={t.engineering.elution.backToList}
        actions={
          <Link
            href="/engineering/elution"
            className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-muted transition-colors hover:text-navy"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
            {t.engineering.elution.title}
          </Link>
        }
      />

      {savedMessage ? <FlashToast>{savedMessage}</FlashToast> : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
              <div>
                <h2 className="section-title">{t.engineering.elution.number}</h2>
                <p className="mt-0.5 font-mono text-[11.5px] text-muted">
                  {elutionNumber(job.seq, job.jobDate)}
                </p>
              </div>
              <StatusBadge
                status={engineeringStatusKey(job.status)}
                label={t.engineering.elution.statuses[job.status]}
              />
            </div>
            <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
              <Detail label={t.engineering.elution.jobDate} value={formatDay(job.jobDate, localeKey)} />
              <Detail label={t.engineering.elution.machine} value={`${job.machine.code} · ${job.machine.name}`} />
              <Detail
                label={t.engineering.elution.startedAt}
                value={job.startedAt ? formatElutionDateTime(job.startedAt, localeKey) : null}
              />
              <Detail
                label={t.engineering.elution.endedAt}
                value={job.endedAt ? formatElutionDateTime(job.endedAt, localeKey) : null}
              />
              <Detail label={t.engineering.elution.totalHours} value={formatHours(job.totalHours, localeKey)} />
              <Detail label={t.engineering.elution.responsible} value={job.responsibleEmployee?.fullName} />
              <Detail label={t.engineering.elution.customer} value={job.customerName} />
              <Detail label={t.engineering.elution.contact} value={job.customerContact} />
              <Detail label={t.engineering.elution.notes} value={job.notes} />
            </dl>
          </section>

          <section className="card">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{t.engineering.elution.estimated}</h2>
              <p className="mt-0.5 text-[12px] leading-5 text-muted">{t.engineering.elution.estimatedHint}</p>
            </div>
            <div className="p-5 sm:p-6">
              <p className="text-[28px] font-bold leading-none tracking-tight text-navy">
                {formatGrams(job.estimatedProduct, localeKey)}
              </p>
            </div>
          </section>

          <section className="card">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{t.engineering.elution.actual}</h2>
              <p className="mt-0.5 text-[12px] leading-5 text-muted">{t.engineering.elution.actualHint}</p>
            </div>
            <div className="p-5 sm:p-6">
              {isVerified ? (
                <>
                  <p className="text-[28px] font-bold leading-none tracking-tight text-success">
                    {formatGrams(job.actualVerifiedOutput ?? 0, localeKey)}
                  </p>
                  <dl className="mt-5 grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
                    <Detail label={t.engineering.elution.verifiedBy} value={job.verifiedBy?.fullName} />
                    <Detail
                      label={t.engineering.elution.verifiedOn}
                      value={job.verifiedAt ? formatDayTime(job.verifiedAt, localeKey) : null}
                    />
                    <Detail
                      label={t.engineering.elution.verificationNote}
                      value={job.verificationNote}
                      />
                  </dl>
                </>
              ) : (
                <p className="text-[13px] text-muted">{t.engineering.elution.verifyBody}</p>
              )}
            </div>
          </section>
        </div>

        <aside className="print-hidden space-y-5">
          <section className="card">
            <div className="border-b border-line px-5 py-4">
              <div className="flex items-center gap-2">
                {isVerified ? (
                  <ShieldCheck className="h-4 w-4 text-success" aria-hidden />
                ) : (
                  <FlaskConical className="h-4 w-4 text-orange-600" aria-hidden />
                )}
                <h2 className="section-title">{t.engineering.elution.verifyTitle}</h2>
              </div>
              <p className="mt-1 text-[12px] leading-5 text-muted">{t.engineering.elution.verifyBody}</p>
            </div>
            <div className="p-5">
              {isVerified ? (
                <p className="text-[12.5px] font-medium text-success">{t.engineering.elution.verified}</p>
              ) : canVerify ? (
                <VerifyOutputForm t={t} jobId={job.id} />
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
