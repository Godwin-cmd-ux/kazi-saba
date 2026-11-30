import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  Archive,
  CalendarPlus,
  ClipboardCheck,
  Download,
  FileText,
  Pencil,
  Plus,
  UserRound,
} from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { FlashToast } from "@/components/ui/flash-toast";
import { DocumentUploadForm } from "@/components/hr/document-upload-form";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { OTHER_DEPARTMENT_CODE } from "@/lib/hr/departments";
import {
  contractNumber,
  documentNumber,
  employeeNumber,
  formatDay,
  formatDayTime,
  hrStatusKey,
  leaveNumber,
  reportNumber,
} from "@/lib/hr/format";
import { buttonClasses } from "@/components/ui/button";
import { initials } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.employees.title };
}

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-[13px] font-medium text-ink">{value || "—"}</dd>
    </div>
  );
}

export default async function EmployeeProfilePage({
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
  assertPageAccess(user, ["management.employees.view"]);

  const employee = await prisma.employee.findUnique({
    where: { id },
    include: {
      department: true,
      position: true,
      supervisor: true,
      createdBy: { select: { fullName: true } },
      user: { select: { id: true, email: true, status: true } },
      contracts: { orderBy: { version: "desc" } },
      events: { orderBy: [{ effectiveDate: "desc" }, { createdAt: "desc" }] },
      documents: { orderBy: { createdAt: "desc" } },
      leaveRequests: {
        orderBy: { createdAt: "desc" },
        take: 10,
        include: {
          requestedBy: { select: { fullName: true } },
          decidedBy: { select: { fullName: true } },
        },
      },
      performanceReports: {
        orderBy: { reportDate: "desc" },
        take: 10,
        include: {
          submittedBy: { select: { fullName: true } },
          reviewedBy: { select: { fullName: true } },
        },
      },
    },
  });

  if (!employee) notFound();

  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const isActive = employee.status === "ACTIVE";
  const canSeeSensitive = canDo(user, "management.sensitive.view");
  const departmentName = locale === "sw" ? employee.department.nameSw : employee.department.name;
  const positionName = employee.position
    ? locale === "sw" && employee.position.titleSw
      ? employee.position.titleSw
      : employee.position.title
    : null;

  const savedMessage =
    query.saved === "created"
      ? t.management.employees.created
      : query.saved === "updated"
        ? t.management.employees.updated
        : query.saved === "document"
          ? t.management.documents.uploaded
          : null;

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <ReportPageHeader
        eyebrow={t.management.eyebrow}
        title={employee.fullName}
        printTitle={`${t.management.employees.title} · ${employee.fullName}`}
        printLabel={t.common.print}
        printPeriod={`${employeeNumber(employee.seq)} · ${departmentName}`}
        printFilters={[
          `${t.management.fields.status}: ${t.management.statuses[employee.status]}`,
          `${t.management.fields.category}: ${t.management.categories[employee.category]}`,
          positionName ? `${t.management.fields.position}: ${positionName}` : "",
        ].filter(Boolean)}
        description={`${employeeNumber(employee.seq)} · ${departmentName}${positionName ? ` · ${positionName}` : ""}`}
        backHref={isActive ? "/management/employees" : "/management/past-workers"}
        backLabel={isActive ? t.management.employees.back : t.common.back}
        actions={
          <>
            {isActive && canDo(user, "management.contracts.create") ? (
              <Link
                href={`/management/contracts/new?employeeId=${employee.id}`}
                className={buttonClasses({ variant: "secondary" })}
              >
                <FileText className="h-4 w-4" aria-hidden />
                {t.management.contracts.new}
              </Link>
            ) : null}
            {isActive && employee.department.code === OTHER_DEPARTMENT_CODE && canDo(user, "management.leave.request") ? (
              <Link
                href={`/management/leave/new?employeeId=${employee.id}`}
                className={buttonClasses({ variant: "secondary" })}
              >
                <CalendarPlus className="h-4 w-4" aria-hidden />
                {t.management.leave.new}
              </Link>
            ) : null}
            {isActive && employee.department.code === OTHER_DEPARTMENT_CODE && canDo(user, "management.performance.submit") ? (
              <Link
                href={`/management/performance/new?employeeId=${employee.id}`}
                className={buttonClasses({ variant: "secondary" })}
              >
                <ClipboardCheck className="h-4 w-4" aria-hidden />
                {t.management.performance.new}
              </Link>
            ) : null}
            {isActive && canDo(user, "management.employees.edit") ? (
              <Link
                href={`/management/employees/${employee.id}/edit`}
                className={buttonClasses({ variant: "navy" })}
              >
                <Pencil className="h-4 w-4" aria-hidden />
                {t.common.edit}
              </Link>
            ) : null}
            {isActive && canDo(user, "management.employees.archive") ? (
              <Link
                href={`/management/employees/${employee.id}/archive`}
                className={buttonClasses({ variant: "secondary", className: "text-danger" })}
              >
                <Archive className="h-4 w-4" aria-hidden />
                {t.management.employees.archive}
              </Link>
            ) : null}
          </>
        }
      />

      {savedMessage ? <FlashToast>{savedMessage}</FlashToast> : null}

      {!isActive ? (
        <div className="rounded-xl border border-line bg-canvas/80 px-4 py-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status="archived" label={t.management.statuses.ARCHIVED} />
            <p className="text-[12.5px] text-muted">{t.management.employees.archivedNotice}</p>
          </div>
          {employee.archivedAt ? (
            <p className="mt-2 text-[12px] text-muted">
              {t.management.employees.archivedOn}: {formatDay(employee.archivedAt, localeKey)}
              {employee.archiveReason ? ` · ${t.management.employees.reason}: ${employee.archiveReason}` : ""}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="grid gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          <section className="card">
            <div className="flex flex-col gap-4 border-b border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <div className="flex items-center gap-3">
                <span className="grid h-12 w-12 place-items-center rounded-full bg-navy text-[14px] font-bold text-white">
                  {initials(employee.fullName)}
                </span>
                <div className="min-w-0">
                  <h2 className="truncate text-[15px] font-semibold text-navy">{employee.fullName}</h2>
                  <p className="text-[12px] text-muted">{employeeNumber(employee.seq)}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={hrStatusKey(employee.status)} label={t.management.statuses[employee.status]} />
                <Badge tone="neutral">{t.management.categories[employee.category]}</Badge>
              </div>
            </div>
            <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6 lg:grid-cols-3">
              <Detail label={t.management.fields.department} value={departmentName} />
              <Detail
                label={t.system.users.fields.employee}
                value={
                  employee.user ? (
                    <Link href={`/system/users/${employee.user.id}`} className="text-orange-700 hover:underline">
                      {employee.user.email} · {t.system.users.statuses[employee.user.status]}
                    </Link>
                  ) : (
                    t.system.users.noAccount
                  )
                }
              />
              <Detail label={t.management.fields.position} value={positionName} />
              <Detail label={t.management.fields.supervisor} value={employee.supervisor?.fullName ?? t.management.employees.noSupervisor} />
              <Detail label={t.management.fields.hiredAt} value={formatDay(employee.hiredAt, localeKey)} />
              <Detail label={t.management.fields.phone} value={employee.phone} />
              <Detail label={t.management.fields.email} value={employee.email} />
            </dl>
          </section>

          <section className="card">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{t.management.employees.personalInfo}</h2>
            </div>
            <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
              <Detail
                label={t.management.fields.dob}
                value={employee.dateOfBirth ? formatDay(employee.dateOfBirth, localeKey) : null}
              />
              <Detail label={t.management.fields.from} value={employee.fromField} />
              <Detail label={t.management.fields.relativeName} value={employee.relativeName} />
              <Detail label={t.management.fields.relativePhone} value={employee.relativePhone} />
              <Detail label={t.management.fields.notes} value={employee.notes} />
            </dl>
          </section>

          <section className="card">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{t.management.employees.sponsorSection}</h2>
            </div>
            <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
              <Detail label={`${t.management.fields.sponsor1} · ${t.management.fields.sponsorName}`} value={employee.sponsor1Name} />
              <Detail label={`${t.management.fields.sponsor1} · ${t.management.fields.sponsorPhone}`} value={employee.sponsor1Phone} />
              <Detail label={`${t.management.fields.sponsor2} · ${t.management.fields.sponsorName}`} value={employee.sponsor2Name} />
              <Detail label={`${t.management.fields.sponsor2} · ${t.management.fields.sponsorPhone}`} value={employee.sponsor2Phone} />
            </dl>
          </section>

          {canSeeSensitive ? (
            <section className="card">
              <div className="border-b border-line px-5 py-4 sm:px-6">
                <h2 className="section-title">{t.management.employees.sensitiveSection}</h2>
                <p className="mt-0.5 text-[12px] text-muted">{t.management.employees.sensitiveHint}</p>
              </div>
              <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
                <Detail label={t.management.fields.nida} value={employee.nidaNumber} />
                <Detail label={t.management.fields.salaryGrade} value={employee.salaryGrade} />
                <Detail label={t.management.fields.bankName} value={employee.bankName} />
                <Detail label={t.management.fields.bankAccount} value={employee.bankAccount} />
              </dl>
            </section>
          ) : null}

          <section className="card">
            <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{t.management.contracts.title}</h2>
              {canDo(user, "management.contracts.create") && isActive ? (
                <Link
                  href={`/management/contracts/new?employeeId=${employee.id}`}
                  className="print-hidden text-[12.5px] font-semibold text-orange-700 underline-offset-4 hover:underline"
                >
                  {t.management.contracts.new}
                </Link>
              ) : null}
            </div>
            {employee.contracts.length === 0 ? (
              <p className="px-5 py-8 text-center text-[12.5px] text-muted">{t.management.contracts.noResults}</p>
            ) : (
              <Table minWidth="min-w-[560px]">
                <thead>
                  <tr>
                    <Th>{t.management.contracts.number}</Th>
                    <Th>{t.management.contracts.version}</Th>
                    <Th>{t.management.contracts.start}</Th>
                    <Th>{t.management.contracts.end}</Th>
                    <Th>{t.management.contracts.statusFilter}</Th>
                  </tr>
                </thead>
                <tbody>
                  {employee.contracts.map((contract) => (
                    <Tr key={contract.id}>
                      <Td>
                        <Link
                          href={`/management/contracts/${contract.id}`}
                          className="font-mono text-[11.5px] font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {contractNumber(contract.seq, contract.startDate)}
                        </Link>
                      </Td>
                      <Td>v{contract.version}</Td>
                      <Td className="whitespace-nowrap">{formatDay(contract.startDate, localeKey)}</Td>
                      <Td className="whitespace-nowrap text-muted">
                        {contract.endDate
                          ? formatDay(contract.endDate, localeKey)
                          : t.management.contracts.noEnd}
                      </Td>
                      <Td>
                        <StatusBadge
                          status={hrStatusKey(contract.status)}
                          label={t.management.statuses[contract.status]}
                        />
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
          </section>

          <section className="card">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{t.management.employees.leaveTitle}</h2>
            </div>
            {employee.leaveRequests.length === 0 ? (
              <p className="px-5 py-8 text-center text-[12.5px] text-muted">{t.management.employees.noLeave}</p>
            ) : (
              <Table minWidth="min-w-[640px]">
                <thead>
                  <tr>
                    <Th>{t.management.leave.type}</Th>
                    <Th>{t.management.leave.period}</Th>
                    <Th>{t.management.leave.days}</Th>
                    <Th>{t.management.leave.tableRequested}</Th>
                    <Th>{t.management.fields.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {employee.leaveRequests.map((request) => (
                    <Tr key={request.id}>
                      <Td>
                        <span className="block font-medium">{t.management.leaveTypes[request.type]}</span>
                        <span className="font-mono text-[10.5px] text-muted">
                          {leaveNumber(request.seq, request.startDate)}
                        </span>
                      </Td>
                      <Td className="whitespace-nowrap text-muted">
                        {formatDay(request.startDate, localeKey)} – {formatDay(request.endDate, localeKey)}
                      </Td>
                      <Td>{request.days}</Td>
                      <Td className="text-muted">{request.requestedBy.fullName}</Td>
                      <Td>
                        <StatusBadge
                          status={hrStatusKey(request.status)}
                          label={t.management.statuses[request.status]}
                        />
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
          </section>

          <section className="card">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{t.management.performance.title}</h2>
            </div>
            {employee.performanceReports.length === 0 ? (
              <p className="px-5 py-8 text-center text-[12.5px] text-muted">{t.management.performance.noResults}</p>
            ) : (
              <Table minWidth="min-w-[640px]">
                <thead>
                  <tr>
                    <Th>{t.management.performance.reportDate}</Th>
                    <Th>{t.management.performance.workCompleted}</Th>
                    <Th>{t.management.performance.submittedBy}</Th>
                    <Th>{t.management.performance.reviewedBy}</Th>
                    <Th>{t.management.fields.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {employee.performanceReports.map((report) => (
                    <Tr key={report.id}>
                      <Td className="whitespace-nowrap">
                        <Link
                          href={`/management/performance/${report.id}`}
                          className="font-mono text-[11px] font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {reportNumber(report.seq, report.reportDate)}
                        </Link>
                      </Td>
                      <Td className="max-w-[280px] truncate print:overflow-visible print:whitespace-normal print:break-words print:text-clip">{report.workCompleted}</Td>
                      <Td>{report.submittedBy?.fullName ?? "—"}</Td>
                      <Td>{report.reviewedBy?.fullName ?? "—"}</Td>
                      <Td>
                        <StatusBadge
                          status={hrStatusKey(report.status)}
                          label={t.management.performance.statuses[report.status]}
                        />
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
          </section>
        </div>

        <aside className="space-y-5">
          <section className="card">
            <div className="border-b border-line px-5 py-4">
              <h2 className="section-title">{t.management.employees.history}</h2>
            </div>
            {employee.events.length === 0 ? (
              <p className="px-5 py-8 text-center text-[12.5px] text-muted">{t.management.employees.historyEmpty}</p>
            ) : (
              <ol className="relative space-y-4 px-5 py-5">
                {employee.events.map((event) => (
                  <li key={event.id} className="relative border-l border-line pl-4">
                    <span className="absolute -left-[4.5px] top-1.5 h-2 w-2 rounded-full bg-orange-600" aria-hidden />
                    <p className="text-[12.5px] font-semibold text-navy">{t.management.history[event.type]}</p>
                    <p className="mt-0.5 text-[11.5px] text-muted">{event.summary}</p>
                    <p className="mt-0.5 text-[11px] text-muted/80">
                      {formatDay(event.effectiveDate, localeKey)}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section className="card">
            <div className="border-b border-line px-5 py-4">
              <h2 className="section-title">{t.management.employees.documentsTitle}</h2>
              <p className="mt-0.5 text-[11.5px] text-muted">{t.management.documents.fileHint}</p>
            </div>
            {employee.documents.length === 0 ? (
              <p className="px-5 py-6 text-center text-[12.5px] text-muted">{t.management.employees.noDocuments}</p>
            ) : (
              <ul className="divide-y divide-line px-5">
                {employee.documents.map((document) => (
                  <li key={document.id} className="flex items-start justify-between gap-3 py-3">
                    <div className="flex min-w-0 items-start gap-2">
                      <FileText className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden />
                      <div className="min-w-0">
                        <p className="truncate print:overflow-visible print:whitespace-normal print:break-words print:text-clip text-[12.5px] font-medium text-ink">
                          {document.title ?? document.fileName}
                        </p>
                        <p className="text-[10.5px] text-muted">
                          {documentNumber(document.seq)} · {Math.max(1, Math.round(document.size / 1024))} KB ·{" "}
                          {formatDay(document.createdAt, localeKey)}
                        </p>
                      </div>
                    </div>
                    <a
                      href={`/api/hr/documents/${document.id}`}
                      className="print-hidden inline-flex shrink-0 items-center gap-1 text-[11.5px] font-semibold text-orange-700 hover:underline"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden />
                      {t.common.download}
                    </a>
                  </li>
                ))}
              </ul>
            )}
            {canDo(user, "management.employees.documents") ? (
              <div className="print-hidden border-t border-line p-5">
                <DocumentUploadForm t={t} target="employee" id={employee.id} />
              </div>
            ) : null}
          </section>

          <section className="card card-pad">
            <h2 className="section-title">{t.management.employees.profileOverview}</h2>
            <dl className="mt-3 space-y-2.5 text-[12px]">
              <div className="flex items-start justify-between gap-3">
                <dt className="text-muted">{t.management.employees.recordedOn}</dt>
                <dd className="text-right font-medium text-ink">{formatDay(employee.createdAt, localeKey)}</dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-muted">{t.management.employees.registeredBy}</dt>
                <dd className="text-right font-medium text-ink">{employee.createdBy?.fullName ?? "—"}</dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-muted">{t.management.employees.number}</dt>
                <dd className="text-right font-mono text-[11.5px] font-medium text-ink">
                  {employeeNumber(employee.seq)}
                </dd>
              </div>
            </dl>
            <div className="mt-4 flex items-center gap-2 rounded-lg bg-canvas px-3 py-2.5 text-[11.5px] text-muted">
              <UserRound className="h-4 w-4 shrink-0 text-navy" aria-hidden />
              {formatDayTime(employee.updatedAt, localeKey)}
            </div>
          </section>

          {isActive && canDo(user, "management.casual_workers.create") ? (
            <Link
              href={`/management/casual-workers/new?departmentId=${employee.departmentId}`}
              className="print-hidden card flex items-center gap-3 p-5 text-[12.5px] font-semibold text-navy transition-colors hover:border-navy-200"
            >
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-orange-50 text-orange-600">
                <Plus className="h-4 w-4" aria-hidden />
              </span>
              {t.management.quick.addCasual}
            </Link>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
