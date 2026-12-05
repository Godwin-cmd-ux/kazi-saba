"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CalendarDays, CheckCircle2, ClipboardList, Clock3 } from "lucide-react";
import type { Dictionary } from "@/i18n";
import { ReportPageHeader } from "@/components/ui/page-header";
import { StatCard } from "@/components/ui/stat-card";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Input } from "@/components/ui/field";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClasses } from "@/components/ui/button";
import { formatDay, hrStatusKey, reportNumber } from "@/lib/hr/format";
import { desktopBridge } from "@/lib/desktop/bridge";

export type PerformanceSummaryDepartment = { id: string; name: string; nameSw: string };

export type PerformanceSummaryReportRow = {
  id: string;
  seq: number | null;
  reportDate: string;
  departmentId: string;
  status: string;
  submittedById: string | null;
  submittedByName: string | null;
  createdAt: string;
};

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function nullableString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function dateString(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (value instanceof Date) return value.toISOString();
  return null;
}

function dayKey(value: string): string {
  return new Date(value).toISOString().slice(0, 10);
}

export function PerformanceSummaryView({
  t,
  locale,
  initialDate,
  initialDepartments,
  initialReports,
  currentUserId,
  currentUserName,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialDate: string;
  initialDepartments: PerformanceSummaryDepartment[];
  initialReports: PerformanceSummaryReportRow[];
  currentUserId: string;
  currentUserName: string;
}) {
  const x = t.management.performance;
  const [date, setDate] = useState(initialDate);
  const [departments, setDepartments] = useState(initialDepartments);
  const [allReports, setAllReports] = useState<PerformanceSummaryReportRow[] | null>(null);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    let cancelled = false;
    void (async () => {
      try {
        const [reportRows, departmentRows, users] = await Promise.all([
          bridge.listRecords({ resource: "DailyPerformanceReport", limit: 5000 }),
          bridge.listRecords({ resource: "Department", limit: 500 }),
          bridge.listRecords({ resource: "User", limit: 2000 }),
        ]);
        if (cancelled) return;
        const usersById = new Map(users.map((row) => [asString(row.id), row]));
        const userName = (id: unknown) => nullableString(usersById.get(asString(id))?.fullName);
        setDepartments(
          departmentRows
            .map((row) => ({
              id: asString(row.id),
              name: asString(row.name),
              nameSw: asString(row.nameSw) || asString(row.name),
              sortOrder: typeof row.sortOrder === "number" ? row.sortOrder : 0,
            }))
            .sort((a, b) => a.sortOrder - b.sortOrder)
            .map(({ id, name, nameSw }) => ({ id, name, nameSw })),
        );
        setAllReports(
          reportRows.map((row) => {
            const submittedById = nullableString(row.submittedById);
            return {
              id: asString(row.id),
              seq: typeof row.seq === "number" ? row.seq : null,
              reportDate: dateString(row.reportDate) ?? "",
              departmentId: asString(row.departmentId),
              status: asString(row.status) || "DRAFT",
              submittedById,
              submittedByName:
                userName(submittedById) ??
                (submittedById === currentUserId ? currentUserName : null),
              createdAt: dateString(row.createdAt) ?? "",
            };
          }),
        );
      } catch {
        // Keep the server-rendered snapshot if the local profile is closed.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [currentUserId, currentUserName]);

  const reports = useMemo(
    () =>
      allReports
        ? allReports
            .filter((report) => dayKey(report.reportDate) === date)
            .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        : initialReports,
    [allReports, initialReports, date],
  );

  const submitted = reports.filter((report) => report.status !== "DRAFT");
  const submittedDeptIds = new Set(submitted.map((report) => report.departmentId));
  const missing = departments.filter((department) => !submittedDeptIds.has(department.id));
  const byDepartment = new Map(
    departments.map((department) => [
      department.id,
      { department, reports: reports.filter((report) => report.departmentId === department.id) },
    ]),
  );

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPageHeader
        eyebrow={t.management.eyebrow}
        title={x.summaryTitle}
        printTitle={x.summaryTitle}
        printLabel={t.common.print}
        printPeriod={formatDay(`${date}T00:00:00.000Z`, localeKey)}
        printFilters={[`${x.summaryDate}: ${date}`]}
        description={x.summaryBody}
        backHref="/management/performance"
        backLabel={x.back}
      />

      <form
        method="get"
        className="print-hidden card flex flex-col gap-3 p-4 sm:flex-row sm:items-end sm:p-5"
        onSubmit={(event) => {
          if (!allReports) return;
          event.preventDefault();
        }}
      >
        <div className="sm:w-64">
          <label htmlFor="date" className="mb-1.5 block text-[13px] font-medium text-ink">
            {x.summaryDate}
          </label>
          <Input
            id="date"
            name="date"
            type="date"
            value={date}
            onChange={(event) => {
              if (event.target.value) setDate(event.target.value);
            }}
          />
        </div>
        <button type="submit" className={buttonClasses({ variant: "navy" })}>
          {t.common.apply}
        </button>
      </form>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={CalendarDays}
          label={x.summaryDate}
          value={formatDay(`${date}T00:00:00.000Z`, localeKey)}
          tone="navy"
        />
        <StatCard icon={ClipboardList} label={x.reportsCount} value={reports.length} tone="navy" />
        <StatCard
          icon={CheckCircle2}
          label={x.submitted}
          value={`${submittedDeptIds.size}/${departments.length}`}
          tone="success"
        />
        <StatCard
          icon={Clock3}
          label={x.departmentsMissing}
          value={missing.length}
          tone={missing.length > 0 ? "warning" : "success"}
        />
      </div>

      <section className="card overflow-hidden">
        <div className="border-b border-line px-5 py-4 sm:px-6">
          <h2 className="section-title">{x.departmentsMissing}</h2>
          <p className="mt-0.5 text-[12px] leading-5 text-muted">{x.summaryNote}</p>
        </div>
        {missing.length === 0 ? (
          <div className="flex flex-wrap gap-2 p-5">
            {departments.map((department) => (
              <Badge key={department.id} tone="success" dot>
                {locale === "sw" ? department.nameSw : department.name}
              </Badge>
            ))}
          </div>
        ) : (
          <div className="flex flex-wrap gap-2 p-5">
            {missing.map((department) => (
              <Badge key={department.id} tone="warning" dot>
                {locale === "sw" ? department.nameSw : department.name}
              </Badge>
            ))}
          </div>
        )}
      </section>

      <section className="card overflow-hidden">
        <div className="border-b border-line px-5 py-4 sm:px-6">
          <h2 className="section-title">{x.title}</h2>
        </div>
        {reports.length === 0 ? (
          <EmptyState icon={ClipboardList} title={x.noReports} />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>{x.department}</Th>
                <Th>{x.reportsCount}</Th>
                <Th>{x.submittedBy}</Th>
                <Th>{t.management.fields.status}</Th>
                <Th align="right" className="print-hidden">{t.common.actions}</Th>
              </tr>
            </thead>
            <tbody>
              {departments.map((department) => {
                const entry = byDepartment.get(department.id);
                if (!entry || entry.reports.length === 0) return null;
                return (
                  <Tr key={department.id}>
                    <Td className="font-medium">
                      {locale === "sw" ? department.nameSw : department.name}
                    </Td>
                    <Td>{entry.reports.length}</Td>
                    <Td className="text-muted">
                      {Array.from(new Set(entry.reports.map((report) => report.submittedByName ?? "—"))).join(", ")}
                    </Td>
                    <Td>
                      <div className="flex flex-wrap gap-1">
                        {entry.reports.map((report) => (
                          <StatusBadge
                            key={report.id}
                            status={hrStatusKey(report.status)}
                            label={x.statuses[report.status as keyof typeof x.statuses] ?? report.status}
                          />
                        ))}
                      </div>
                    </Td>
                    <Td align="right" className="print-hidden">
                      <div className="flex flex-wrap justify-end gap-1">
                        {entry.reports.map((report) => (
                          <Link
                            key={report.id}
                            href={`/management/performance/${report.id}`}
                            className="text-[11.5px] font-semibold text-orange-700 hover:underline"
                          >
                            {report.seq === null
                              ? "—"
                              : reportNumber(report.seq, report.reportDate).slice(-3)}
                          </Link>
                        ))}
                      </div>
                    </Td>
                  </Tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </section>

      {reports.length > 0 ? (
        <section className="card overflow-hidden">
          <div className="border-b border-line px-5 py-4 sm:px-6">
            <h2 className="section-title">{x.summaryTitle}</h2>
          </div>
          <Table>
            <thead>
              <tr>
                <Th>{x.reportDate}</Th>
                <Th>{x.department}</Th>
                <Th>{x.submittedBy}</Th>
                <Th>{t.management.fields.status}</Th>
                <Th align="right" className="print-hidden">{t.common.actions}</Th>
              </tr>
            </thead>
            <tbody>
              {reports.map((report) => {
                const department = departments.find((entry) => entry.id === report.departmentId);
                return (
                  <Tr key={report.id}>
                    <Td className="font-mono text-[11.5px] text-muted">
                      {report.seq === null ? "—" : reportNumber(report.seq, report.reportDate)}
                    </Td>
                    <Td>{department ? (locale === "sw" ? department.nameSw : department.name) : "—"}</Td>
                    <Td className="text-muted">{report.submittedByName ?? "—"}</Td>
                    <Td>
                      <StatusBadge
                        status={hrStatusKey(report.status)}
                        label={x.statuses[report.status as keyof typeof x.statuses] ?? report.status}
                      />
                    </Td>
                    <Td align="right" className="print-hidden">
                      <Link
                        href={`/management/performance/${report.id}`}
                        className={buttonClasses({ variant: "ghost", size: "sm" })}
                      >
                        {x.viewReport}
                      </Link>
                    </Td>
                  </Tr>
                );
              })}
            </tbody>
          </Table>
        </section>
      ) : null}
    </div>
  );
}
