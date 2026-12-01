"use client";

import { useCallback, useEffect, useState } from "react";
import { CalendarDays, Coins, HardHat } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/badge";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { FlashToast } from "@/components/ui/flash-toast";
import { CasualAssignmentForm, MarkCasualInactiveButton } from "@/components/hr/casual-actions";
import type { Dictionary } from "@/i18n";
import { casualNumber, formatDay, formatTzs, hrStatusKey, todayUtc, toDateInput } from "@/lib/hr/format";
import { desktopBridge } from "@/lib/desktop/bridge";

type Assignment = { id: string; workDate: string | null; description: string; days: number };
type Worker = {
  id: string;
  seq: number | null;
  fullName: string;
  phone: string;
  fromField: string | null;
  relativeContacts: string | null;
  department: string;
  departmentSw: string;
  dailyRate: number;
  startDate: string | null;
  endDate: string | null;
  status: string;
  notes: string | null;
};

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function dateString(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (value instanceof Date) return value.toISOString();
  return null;
}

export function CasualWorkerProfileView({
  t,
  locale,
  initialWorker,
  initialAssignments,
  savedMessage,
  canRecord,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialWorker: Worker;
  initialAssignments: Assignment[];
  savedMessage: string | null;
  canRecord: boolean;
}) {
  const [worker, setWorker] = useState(initialWorker);
  const [assignments, setAssignments] = useState(initialAssignments);
  const [toast, setToast] = useState<string | null>(savedMessage);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  const reload = useCallback(async () => {
    const bridge = desktopBridge();
    if (!bridge) return;
    try {
      const [row, departments, assignmentRows] = await Promise.all([
        bridge.getRecord({ resource: "CasualWorker", id: initialWorker.id }),
        bridge.listRecords({ resource: "Department", limit: 500 }),
        bridge.listRecords({ resource: "CasualAssignment", limit: 500, where: { workerId: initialWorker.id } }),
      ]);
      if (!row) return;
      const department = departments.find((entry) => entry.id === row.departmentId);
      setWorker({
        id: asString(row.id),
        seq: typeof row.seq === "number" ? row.seq : null,
        fullName: asString(row.fullName),
        phone: asString(row.phone),
        fromField: typeof row.fromField === "string" ? row.fromField : null,
        relativeContacts: typeof row.relativeContacts === "string" ? row.relativeContacts : null,
        department: asString(department?.name) || "—",
        departmentSw: asString(department?.nameSw) || asString(department?.name) || "—",
        dailyRate: Number(row.dailyRate ?? 0),
        startDate: dateString(row.startDate),
        endDate: dateString(row.endDate),
        status: asString(row.status) || "ACTIVE",
        notes: typeof row.notes === "string" ? row.notes : null,
      });
      setAssignments(
        assignmentRows
          .map((entry) => ({
            id: asString(entry.id),
            workDate: dateString(entry.workDate),
            description: asString(entry.description),
            days: Number(entry.days ?? 0),
          }))
          .sort((a, b) => (b.workDate ?? "").localeCompare(a.workDate ?? "")),
      );
    } catch {
      // Keep the server-rendered snapshot if the local profile is closed.
    }
  }, [initialWorker.id]);

  useEffect(() => {
    void reload();
    const timer = window.setInterval(() => void reload(), 10_000);
    return () => window.clearInterval(timer);
  }, [reload]);

  const isActive = worker.status === "ACTIVE";
  const totalDays = assignments.reduce((sum, assignment) => sum + assignment.days, 0);
  const totalPay = totalDays * worker.dailyRate;
  const department = locale === "sw" ? worker.departmentSw : worker.department;

  function Detail({ label, value }: { label: string; value: React.ReactNode }) {
    return (
      <div className="min-w-0">
        <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
        <dd className="mt-0.5 break-words text-[13px] font-medium text-ink">{value || "—"}</dd>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPageHeader
        eyebrow={worker.seq !== null ? casualNumber(worker.seq) : "—"}
        title={worker.fullName}
        printTitle={`${t.management.casual.title} · ${worker.fullName}`}
        printLabel={t.common.print}
        printPeriod={worker.seq !== null ? casualNumber(worker.seq) : "—"}
        printFilters={[
          `${t.management.fields.department}: ${department}`,
          `${t.management.fields.status}: ${
            t.management.statuses[worker.status as keyof typeof t.management.statuses] ?? worker.status
          }`,
        ]}
        description={`${department} · ${formatTzs(worker.dailyRate)}`}
        backHref="/management/casual-workers"
        backLabel={t.management.casual.back}
        actions={
          <StatusBadge
            status={hrStatusKey(worker.status)}
            label={t.management.statuses[worker.status as keyof typeof t.management.statuses] ?? worker.status}
          />
        }
      />

      {toast ? <FlashToast>{toast}</FlashToast> : null}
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
            <p className="text-[20px] font-bold leading-tight text-navy">{assignments.length}</p>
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

            {assignments.length === 0 ? (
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
                      {assignments.map((assignment) => (
                        <Tr key={assignment.id}>
                          <Td className="whitespace-nowrap">
                            {assignment.workDate ? formatDay(assignment.workDate, localeKey) : "—"}
                          </Td>
                          <Td>{assignment.description}</Td>
                          <Td align="right">{assignment.days.toLocaleString()}</Td>
                          <Td align="right" className="whitespace-nowrap text-muted">
                            {formatTzs(assignment.days * worker.dailyRate)}
                          </Td>
                        </Tr>
                      ))}
                    </tbody>
                  </Table>
                </div>
                <ul className="divide-y divide-line sm:hidden print:hidden">
                  {assignments.map((assignment) => (
                    <li key={assignment.id} className="px-5 py-3">
                      <div className="flex items-start justify-between gap-3">
                        <p className="text-[12.5px] font-medium text-ink">{assignment.description}</p>
                        <span className="shrink-0 text-[11.5px] font-semibold text-navy">{assignment.days}d</span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-muted">
                        {assignment.workDate ? formatDay(assignment.workDate, localeKey) : "—"} ·{" "}
                        {formatTzs(assignment.days * worker.dailyRate)}
                      </p>
                    </li>
                  ))}
                </ul>
              </>
            )}

            {isActive && canRecord ? (
              <div className="print-hidden border-t border-line p-5 sm:p-6">
                <h3 className="mb-3 text-[12.5px] font-semibold text-navy">{t.management.casual.addAssignment}</h3>
                <CasualAssignmentForm
                  t={t}
                  workerId={worker.id}
                  today={toDateInput(todayUtc())}
                  onSaved={() => {
                    setToast(t.management.casual.assignmentSaved);
                    void reload();
                  }}
                />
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
              <Detail label={t.management.fields.department} value={department} />
              <Detail
                label={t.management.fields.startDate}
                value={worker.startDate ? formatDay(worker.startDate, localeKey) : null}
              />
              <Detail
                label={t.management.fields.endDate}
                value={worker.endDate ? formatDay(worker.endDate, localeKey) : null}
              />
              <Detail label={t.management.fields.notes} value={worker.notes} />
            </dl>
          </section>

          {isActive && canRecord ? (
            <section className="print-hidden card card-pad">
              <h2 className="section-title">{t.management.fields.status}</h2>
              <p className="mt-1.5 text-[12px] leading-5 text-muted">{t.management.casual.inactiveHint}</p>
              <div className="mt-3">
                <MarkCasualInactiveButton
                  t={t}
                  workerId={worker.id}
                  onSaved={() => {
                    setToast(t.management.casual.markedInactive);
                    void reload();
                  }}
                />
              </div>
            </section>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
