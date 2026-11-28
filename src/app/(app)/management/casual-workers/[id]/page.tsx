import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CalendarDays, Coins, HardHat } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/badge";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { FlashToast } from "@/components/ui/flash-toast";
import { CasualAssignmentForm, MarkCasualInactiveButton } from "@/components/hr/casual-actions";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { casualNumber, formatDay, formatTzs, hrStatusKey, toDateInput, todayUtc } from "@/lib/hr/format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.casual.title };
}

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-[13px] font-medium text-ink">{value || "—"}</dd>
    </div>
  );
}

export default async function CasualWorkerDetailPage({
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
  assertPageAccess(user, ["management.casual_workers.view"]);

  const worker = await prisma.casualWorker.findUnique({
    where: { id },
    include: {
      department: true,
      assignments: { orderBy: [{ workDate: "desc" }, { createdAt: "desc" }], take: 100 },
    },
  });
  if (!worker) notFound();

  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const isActive = worker.status === "ACTIVE";
  const totalDays = worker.assignments.reduce((sum, assignment) => sum + Number(assignment.days), 0);
  const totalPay = totalDays * Number(worker.dailyRate);

  const savedMessage =
    query.saved === "created"
      ? t.management.casual.created
      : query.saved === "assignment"
        ? t.management.casual.assignmentSaved
        : query.saved === "inactive"
          ? t.management.casual.markedInactive
          : null;

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPageHeader
        eyebrow={casualNumber(worker.seq)}
        title={worker.fullName}
        printTitle={`${t.management.casual.title} · ${worker.fullName}`}
        printLabel={t.common.print}
        printPeriod={casualNumber(worker.seq)}
        printFilters={[
          `${t.management.fields.department}: ${locale === "sw" ? worker.department.nameSw : worker.department.name}`,
          `${t.management.fields.status}: ${t.management.statuses[worker.status]}`,
        ]}
        description={`${locale === "sw" ? worker.department.nameSw : worker.department.name} · ${formatTzs(worker.dailyRate)}`}
        backHref="/management/casual-workers"
        backLabel={t.management.casual.back}
        actions={
          <StatusBadge status={hrStatusKey(worker.status)} label={t.management.statuses[worker.status]} />
        }
      />

      {savedMessage ? <FlashToast>{savedMessage}</FlashToast> : null}
      {!isActive ? (
        <div className="rounded-xl border border-line bg-canvas/80 px-4 py-3">
          <p className="text-[12.5px] text-muted">{t.management.casual.inactiveNote}</p>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <article className="card flex items-center gap-3 p-4 sm:p-5">
          <span className="grid h-10 w-10 place-items-center rounded-lg bg-navy-100/70 text-navy">
            <HardHat className="h-[18px] w-[18px]" aria-hidden />
          </span>
          <div>
            <p className="text-[11.5px] text-muted">{t.management.casual.totalAssignments}</p>
            <p className="text-[20px] font-bold leading-tight text-navy">{worker.assignments.length}</p>
          </div>
        </article>
        <article className="card flex items-center gap-3 p-4 sm:p-5">
          <span className="grid h-10 w-10 place-items-center rounded-lg bg-orange-50 text-orange-600">
            <CalendarDays className="h-[18px] w-[18px]" aria-hidden />
          </span>
          <div>
            <p className="text-[11.5px] text-muted">{t.management.casual.totalDays}</p>
            <p className="text-[20px] font-bold leading-tight text-navy">{totalDays.toLocaleString()}</p>
          </div>
        </article>
        <article className="card flex items-center gap-3 p-4 sm:p-5">
          <span className="grid h-10 w-10 place-items-center rounded-lg bg-success/10 text-success">
            <Coins className="h-[18px] w-[18px]" aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="text-[11.5px] text-muted">{t.management.casual.totalPay}</p>
            <p className="truncate text-[18px] font-bold leading-tight text-navy">{formatTzs(totalPay)}</p>
          </div>
        </article>
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          <section className="card">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{t.management.casual.assignmentsTitle}</h2>
              <p className="mt-0.5 text-[12px] leading-5 text-muted">{t.management.casual.assignmentsBody}</p>
            </div>

            {worker.assignments.length === 0 ? (
              <EmptyState icon={HardHat} title={t.management.casual.noAssignments} />
            ) : (
              <>
                <div className="hidden sm:block print:block">
                  <Table minWidth="min-w-[560px]">
                    <thead>
                      <tr>
                        <Th>{t.management.casual.workDate}</Th>
                        <Th>{t.management.casual.description}</Th>
                        <Th align="right">{t.management.casual.days}</Th>
                        <Th align="right">{t.management.casual.dailyRate}</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {worker.assignments.map((assignment) => (
                        <Tr key={assignment.id}>
                          <Td className="whitespace-nowrap">{formatDay(assignment.workDate, localeKey)}</Td>
                          <Td>{assignment.description}</Td>
                          <Td align="right">{Number(assignment.days).toLocaleString()}</Td>
                          <Td align="right" className="whitespace-nowrap text-muted">
                            {formatTzs(Number(assignment.days) * Number(worker.dailyRate))}
                          </Td>
                        </Tr>
                      ))}
                    </tbody>
                  </Table>
                </div>
                <ul className="divide-y divide-line sm:hidden print:hidden">
                  {worker.assignments.map((assignment) => (
                    <li key={assignment.id} className="px-5 py-3">
                      <div className="flex items-start justify-between gap-3">
                        <p className="text-[12.5px] font-medium text-ink">{assignment.description}</p>
                        <span className="shrink-0 text-[11.5px] font-semibold text-navy">
                          {Number(assignment.days)}d
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-muted">
                        {formatDay(assignment.workDate, localeKey)} ·{" "}
                        {formatTzs(Number(assignment.days) * Number(worker.dailyRate))}
                      </p>
                    </li>
                  ))}
                </ul>
              </>
            )}

            {isActive && canDo(user, "management.casual_workers.create") ? (
              <div className="print-hidden border-t border-line p-5 sm:p-6">
                <h3 className="mb-3 text-[12.5px] font-semibold text-navy">{t.management.casual.addAssignment}</h3>
                <CasualAssignmentForm t={t} workerId={worker.id} today={toDateInput(todayUtc())} />
              </div>
            ) : null}
          </section>
        </div>

        <aside className="space-y-5">
          <section className="card">
            <div className="border-b border-line px-5 py-4">
              <h2 className="section-title">{t.management.employees.personalInfo}</h2>
            </div>
            <dl className="grid gap-x-5 gap-y-4 p-5">
              <Detail label={t.management.fields.phone} value={worker.phone} />
              <Detail label={t.management.fields.from} value={worker.fromField} />
              <Detail label={t.management.fields.relativeName} value={worker.relativeContacts} />
              <Detail
                label={t.management.fields.department}
                value={locale === "sw" ? worker.department.nameSw : worker.department.name}
              />
              <Detail label={t.management.fields.startDate} value={formatDay(worker.startDate, localeKey)} />
              <Detail
                label={t.management.fields.endDate}
                value={worker.endDate ? formatDay(worker.endDate, localeKey) : null}
              />
              <Detail label={t.management.fields.notes} value={worker.notes} />
            </dl>
          </section>

          {isActive && canDo(user, "management.casual_workers.create") ? (
            <section className="print-hidden card card-pad">
              <h2 className="section-title">{t.management.fields.status}</h2>
              <p className="mt-1.5 text-[12px] leading-5 text-muted">{t.management.casual.inactiveHint}</p>
              <div className="mt-3">
                <MarkCasualInactiveButton t={t} workerId={worker.id} />
              </div>
            </section>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
