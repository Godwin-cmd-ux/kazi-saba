import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDays, CheckCircle2, ClipboardList, Clock3 } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { StatCard } from "@/components/ui/stat-card";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Input } from "@/components/ui/field";
import { EmptyState } from "@/components/ui/empty-state";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertDepartmentAccess, assertPageAccess } from "@/lib/hr/access";
import {
  formatDay,
  hrStatusKey,
  parseDateInput,
  reportNumber,
  todayUtc,
} from "@/lib/hr/format";
import { buttonClasses } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.performance.summaryTitle };
}

export default async function PerformanceSummaryPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([getDictionary(), requireUser(), searchParams]);
  assertDepartmentAccess(user, "management");
  assertPageAccess(user, ["management.performance.view"]);

  const selectedDate = parseDateInput(params.date ?? null) ?? todayUtc();
  const dateInput = selectedDate.toISOString().slice(0, 10);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  const [departments, reports] = await Promise.all([
    prisma.department.findMany({ orderBy: { sortOrder: "asc" } }),
    prisma.dailyPerformanceReport.findMany({
      where: { reportDate: selectedDate },
      include: {
        department: true,
        submittedBy: { select: { fullName: true } },
      },
      orderBy: { createdAt: "asc" },
    }),
  ]);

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
        title={t.management.performance.summaryTitle}
        printTitle={t.management.performance.summaryTitle}
        printLabel={t.common.print}
        printPeriod={formatDay(selectedDate, localeKey)}
        printFilters={[`${t.management.performance.summaryDate}: ${dateInput}`]}
        description={t.management.performance.summaryBody}
        backHref="/management/performance"
        backLabel={t.management.performance.back}
      />

      <form method="get" className="print-hidden card flex flex-col gap-3 p-4 sm:flex-row sm:items-end sm:p-5">
        <div className="sm:w-64">
          <label htmlFor="date" className="mb-1.5 block text-[13px] font-medium text-ink">
            {t.management.performance.summaryDate}
          </label>
          <Input id="date" name="date" type="date" defaultValue={dateInput} />
        </div>
        <button type="submit" className={buttonClasses({ variant: "navy" })}>
          {t.common.apply}
        </button>
      </form>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={CalendarDays}
          label={t.management.performance.summaryDate}
          value={formatDay(selectedDate, localeKey)}
          tone="navy"
        />
        <StatCard
          icon={ClipboardList}
          label={t.management.performance.reportsCount}
          value={reports.length}
          tone="navy"
        />
        <StatCard
          icon={CheckCircle2}
          label={t.management.performance.submitted}
          value={`${submittedDeptIds.size}/${departments.length}`}
          tone="success"
        />
        <StatCard
          icon={Clock3}
          label={t.management.performance.departmentsMissing}
          value={missing.length}
          tone={missing.length > 0 ? "warning" : "success"}
        />
      </div>

      <section className="card overflow-hidden">
        <div className="border-b border-line px-5 py-4 sm:px-6">
          <h2 className="section-title">{t.management.performance.departmentsMissing}</h2>
          <p className="mt-0.5 text-[12px] leading-5 text-muted">{t.management.performance.summaryNote}</p>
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
          <h2 className="section-title">{t.management.performance.title}</h2>
        </div>
        {reports.length === 0 ? (
          <EmptyState icon={ClipboardList} title={t.management.performance.noReports} />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>{t.management.performance.department}</Th>
                <Th>{t.management.performance.reportsCount}</Th>
                <Th>{t.management.performance.submittedBy}</Th>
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
                      {Array.from(new Set(entry.reports.map((report) => report.submittedBy?.fullName ?? "—"))).join(", ")}
                    </Td>
                    <Td>
                      <div className="flex flex-wrap gap-1">
                        {entry.reports.map((report) => (
                          <StatusBadge
                            key={report.id}
                            status={hrStatusKey(report.status)}
                            label={t.management.performance.statuses[report.status]}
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
                            {reportNumber(report.seq, report.reportDate).slice(-3)}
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
            <h2 className="section-title">{t.management.performance.summaryTitle}</h2>
          </div>
          <Table>
            <thead>
              <tr>
                <Th>{t.management.performance.reportDate}</Th>
                <Th>{t.management.performance.department}</Th>
                <Th>{t.management.performance.submittedBy}</Th>
                <Th>{t.management.fields.status}</Th>
                <Th align="right" className="print-hidden">{t.common.actions}</Th>
              </tr>
            </thead>
            <tbody>
              {reports.map((report) => (
                <Tr key={report.id}>
                  <Td className="font-mono text-[11.5px] text-muted">{reportNumber(report.seq, report.reportDate)}</Td>
                  <Td>{locale === "sw" ? report.department.nameSw : report.department.name}</Td>
                  <Td className="text-muted">{report.submittedBy?.fullName ?? "—"}</Td>
                  <Td>
                    <StatusBadge
                      status={hrStatusKey(report.status)}
                      label={t.management.performance.statuses[report.status]}
                    />
                  </Td>
                  <Td align="right" className="print-hidden">
                    <Link
                      href={`/management/performance/${report.id}`}
                      className={buttonClasses({ variant: "ghost", size: "sm" })}
                    >
                      {t.management.performance.viewReport}
                    </Link>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </section>
      ) : null}
    </div>
  );
}
