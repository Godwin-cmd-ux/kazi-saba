"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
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
import type { Dictionary } from "@/i18n";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { DocumentUploadForm } from "@/components/hr/document-upload-form";
import { FlashToast } from "@/components/ui/flash-toast";
import { buttonClasses } from "@/components/ui/button";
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
import { initials } from "@/lib/utils";
import { desktopBridge } from "@/lib/desktop/bridge";

export type EmployeeProfileData = {
  id: string;
  seq: number | null;
  fullName: string;
  phone: string;
  email: string | null;
  status: string;
  category: string;
  departmentId: string;
  departmentCode: string;
  departmentName: string;
  departmentNameSw: string;
  positionTitle: string | null;
  positionTitleSw: string | null;
  supervisorName: string | null;
  hiredAt: string | null;
  archivedAt: string | null;
  archiveReason: string | null;
  dateOfBirth: string | null;
  fromField: string | null;
  relativeName: string | null;
  relativePhone: string | null;
  notes: string | null;
  sponsor1Name: string | null;
  sponsor1Phone: string | null;
  sponsor2Name: string | null;
  sponsor2Phone: string | null;
  nidaNumber: string | null;
  salaryGrade: string | null;
  bankName: string | null;
  bankAccount: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  createdByName: string | null;
  userEmail: string | null;
  userStatus: string | null;
  userId: string | null;
  contracts: {
    id: string;
    seq: number | null;
    version: number;
    startDate: string | null;
    endDate: string | null;
    status: string;
  }[];
  leaveRequests: {
    id: string;
    seq: number | null;
    type: string;
    startDate: string | null;
    endDate: string | null;
    days: number;
    requestedByName: string | null;
    status: string;
  }[];
  performanceReports: {
    id: string;
    seq: number | null;
    reportDate: string | null;
    workCompleted: string;
    submittedByName: string | null;
    reviewedByName: string | null;
    status: string;
  }[];
  events: { id: string; type: string; summary: string; effectiveDate: string | null }[];
  documents: {
    id: string;
    seq: number | null;
    title: string | null;
    fileName: string;
    size: number;
    createdAt: string | null;
  }[];
};

export type EmployeeProfilePermissions = {
  canEdit: boolean;
  canArchive: boolean;
  canUploadDocuments: boolean;
  canCreateContract: boolean;
  canAddLeave: boolean;
  canAddPerformance: boolean;
  canAddCasual: boolean;
  canSeeSensitive: boolean;
};

function day(value: string | null | undefined, locale: string): string {
  return value ? formatDay(value, locale) : "—";
}

function time(value: string | null | undefined, locale: string): string {
  return value ? formatDayTime(value, locale) : "—";
}

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-[13px] font-medium text-ink">{value || "—"}</dd>
    </div>
  );
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function asDate(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (value instanceof Date) return value.toISOString();
  return null;
}

function byDateDesc(a: { at: string | null }, b: { at: string | null }): number {
  return (b.at ?? "").localeCompare(a.at ?? "");
}

async function loadLocalProfile(id: string): Promise<EmployeeProfileData | null> {
  const bridge = desktopBridge();
  if (!bridge) return null;
  const [employee, departments, positions, contracts, events, leave, performance, documents, users] =
    await Promise.all([
      bridge.getRecord({ resource: "Employee", id }),
      bridge.listRecords({ resource: "Department", limit: 500 }),
      bridge.listRecords({ resource: "Position", limit: 500 }),
      bridge.listRecords({ resource: "EmploymentContract", where: { employeeId: id }, limit: 500 }),
      bridge.listRecords({ resource: "EmploymentEvent", where: { employeeId: id }, limit: 500 }),
      bridge.listRecords({ resource: "LeaveRequest", where: { employeeId: id }, limit: 100 }),
      bridge.listRecords({ resource: "DailyPerformanceReport", where: { employeeId: id }, limit: 100 }),
      bridge.listRecords({ resource: "HrDocument", where: { employeeId: id }, limit: 200 }).catch(() => []),
      bridge.listRecords({ resource: "User", limit: 2000 }),
    ]);
  if (!employee) return null;
  const usersById = new Map(users.map((row) => [asString(row.id), row]));
  const userName = (userId: unknown) =>
    typeof usersById.get(asString(userId))?.fullName === "string"
      ? (usersById.get(asString(userId))?.fullName as string)
      : null;

  const departmentMap = new Map(departments.map((row) => [asString(row.id), row]));
  const positionMap = new Map(positions.map((row) => [asString(row.id), row]));
  const department = departmentMap.get(asString(employee.departmentId));
  const position = positionMap.get(asString(employee.positionId));
  const supervisorId = asString(employee.supervisorId);
  const supervisor = supervisorId ? await bridge.getRecord({ resource: "Employee", id: supervisorId }) : null;

  return {
    id: asString(employee.id),
    seq: typeof employee.seq === "number" ? employee.seq : null,
    fullName: asString(employee.fullName),
    phone: asString(employee.phone),
    email: typeof employee.email === "string" ? employee.email : null,
    status: asString(employee.status) || "ACTIVE",
    category: asString(employee.category) || "PERMANENT",
    departmentId: asString(employee.departmentId),
    departmentCode: asString(department?.code),
    departmentName: asString(department?.name) || "—",
    departmentNameSw: asString(department?.nameSw) || asString(department?.name) || "—",
    positionTitle: typeof position?.title === "string" ? position.title : null,
    positionTitleSw: typeof position?.titleSw === "string" ? position.titleSw : null,
    supervisorName: typeof supervisor?.fullName === "string" ? supervisor.fullName : null,
    hiredAt: asDate(employee.hiredAt),
    archivedAt: asDate(employee.archivedAt),
    archiveReason: typeof employee.archiveReason === "string" ? employee.archiveReason : null,
    dateOfBirth: asDate(employee.dateOfBirth),
    fromField: typeof employee.fromField === "string" ? employee.fromField : null,
    relativeName: typeof employee.relativeName === "string" ? employee.relativeName : null,
    relativePhone: typeof employee.relativePhone === "string" ? employee.relativePhone : null,
    notes: typeof employee.notes === "string" ? employee.notes : null,
    sponsor1Name: typeof employee.sponsor1Name === "string" ? employee.sponsor1Name : null,
    sponsor1Phone: typeof employee.sponsor1Phone === "string" ? employee.sponsor1Phone : null,
    sponsor2Name: typeof employee.sponsor2Name === "string" ? employee.sponsor2Name : null,
    sponsor2Phone: typeof employee.sponsor2Phone === "string" ? employee.sponsor2Phone : null,
    nidaNumber: typeof employee.nidaNumber === "string" ? employee.nidaNumber : null,
    salaryGrade: typeof employee.salaryGrade === "string" ? employee.salaryGrade : null,
    bankName: typeof employee.bankName === "string" ? employee.bankName : null,
    bankAccount: typeof employee.bankAccount === "string" ? employee.bankAccount : null,
    createdAt: asDate(employee.createdAt),
    updatedAt: asDate(employee.updatedAt),
    createdByName: userName(employee.createdById),
    userEmail: null,
    userStatus: null,
    userId: null,
    contracts: contracts
      .map((row) => ({
        id: asString(row.id),
        seq: typeof row.seq === "number" ? row.seq : null,
        version: typeof row.version === "number" ? row.version : 1,
        startDate: asDate(row.startDate),
        endDate: asDate(row.endDate),
        status: asString(row.status) || "ACTIVE",
      }))
      .sort((a, b) => (b.startDate ?? "").localeCompare(a.startDate ?? "")),
    leaveRequests: leave
      .map((row) => ({
        id: asString(row.id),
        seq: typeof row.seq === "number" ? row.seq : null,
        type: asString(row.type),
        startDate: asDate(row.startDate),
        endDate: asDate(row.endDate),
        days: typeof row.days === "number" ? row.days : 0,
        requestedByName: userName(row.requestedById),
        status: asString(row.status),
      }))
      .sort((a, b) => (b.startDate ?? "").localeCompare(a.startDate ?? ""))
      .slice(0, 10),
    performanceReports: performance
      .map((row) => ({
        id: asString(row.id),
        seq: typeof row.seq === "number" ? row.seq : null,
        reportDate: asDate(row.reportDate),
        workCompleted: asString(row.workCompleted),
        submittedByName: userName(row.submittedById),
        reviewedByName: userName(row.reviewedById),
        status: asString(row.status),
      }))
      .sort((a, b) => (b.reportDate ?? "").localeCompare(a.reportDate ?? ""))
      .slice(0, 10),
    events: events
      .map((row) => ({
        id: asString(row.id),
        type: asString(row.type),
        summary: asString(row.summary),
        effectiveDate: asDate(row.effectiveDate),
        at: asDate(row.effectiveDate) ?? asDate(row.createdAt),
      }))
      .sort(byDateDesc)
      .slice(0, 20),
    documents: documents
      .map((row) => ({
        id: asString(row.id),
        seq: typeof row.seq === "number" ? row.seq : null,
        title: typeof row.title === "string" ? row.title : null,
        fileName: asString(row.fileName) || "Document",
        size: typeof row.size === "number" ? row.size : 0,
        createdAt: asDate(row.createdAt),
      }))
      .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? "")),
  };
}

export function EmployeeProfileView({
  t,
  locale,
  employee: initialEmployee,
  permissions,
  initialSaved,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  employee: EmployeeProfileData;
  permissions: EmployeeProfilePermissions;
  initialSaved: "created" | "updated" | "document" | null;
}) {
  const [employee, setEmployee] = useState(initialEmployee);
  const [saved, setSaved] = useState(initialSaved);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    if (!desktopBridge()) return;
    setOffline(true);
    const refresh = () => {
      void loadLocalProfile(initialEmployee.id)
        .then((next) => {
          if (next) setEmployee(next);
        })
        .catch(() => {
          // Keep the last rendered profile if the local read fails.
        });
    };
    refresh();
    const timer = window.setInterval(refresh, 10_000);
    return () => window.clearInterval(timer);
  }, [initialEmployee.id]);

  useEffect(() => {
    if (!saved) return;
    const timer = window.setTimeout(() => setSaved(null), 4_000);
    return () => window.clearTimeout(timer);
  }, [saved]);

  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const isActive = employee.status === "ACTIVE";
  const canSeeSensitive = permissions.canSeeSensitive;
  const departmentName = locale === "sw" ? employee.departmentNameSw : employee.departmentName;
  const positionName =
    locale === "sw" && employee.positionTitleSw ? employee.positionTitleSw : employee.positionTitle;

  const savedMessage = !saved
    ? null
    : saved === "created"
      ? t.management.employees.created
      : saved === "updated"
        ? t.management.employees.updated
        : t.management.documents.uploaded;

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <ReportPageHeader
        eyebrow={t.management.eyebrow}
        title={employee.fullName}
        printTitle={`${t.management.employees.title} · ${employee.fullName}`}
        printLabel={t.common.print}
        printPeriod={`${employee.seq !== null ? employeeNumber(employee.seq) : "—"} · ${departmentName}`}
        printFilters={[
          `${t.management.fields.status}: ${t.management.statuses[employee.status as keyof typeof t.management.statuses] ?? employee.status}`,
          `${t.management.fields.category}: ${t.management.categories[employee.category as keyof typeof t.management.categories] ?? employee.category}`,
          positionName ? `${t.management.fields.position}: ${positionName}` : "",
        ].filter(Boolean)}
        description={`${employee.seq !== null ? employeeNumber(employee.seq) : "—"} · ${departmentName}${positionName ? ` · ${positionName}` : ""}`}
        backHref={isActive ? "/management/employees" : "/management/past-workers"}
        backLabel={isActive ? t.management.employees.back : t.common.back}
        actions={
          <>
            {isActive && permissions.canCreateContract ? (
              <Link
                href={`/management/contracts/new?employeeId=${employee.id}`}
                className={buttonClasses({ variant: "secondary" })}
              >
                <FileText className="h-4 w-4" aria-hidden />
                {t.management.contracts.new}
              </Link>
            ) : null}
            {isActive && employee.departmentCode === OTHER_DEPARTMENT_CODE && permissions.canAddLeave ? (
              <Link
                href={`/management/leave/new?employeeId=${employee.id}`}
                className={buttonClasses({ variant: "secondary" })}
              >
                <CalendarPlus className="h-4 w-4" aria-hidden />
                {t.management.leave.new}
              </Link>
            ) : null}
            {isActive && employee.departmentCode === OTHER_DEPARTMENT_CODE && permissions.canAddPerformance ? (
              <Link
                href={`/management/performance/new?employeeId=${employee.id}`}
                className={buttonClasses({ variant: "secondary" })}
              >
                <ClipboardCheck className="h-4 w-4" aria-hidden />
                {t.management.performance.new}
              </Link>
            ) : null}
            {isActive && permissions.canEdit ? (
              <Link
                href={`/management/employees/${employee.id}/edit`}
                className={buttonClasses({ variant: "navy" })}
              >
                <Pencil className="h-4 w-4" aria-hidden />
                {t.common.edit}
              </Link>
            ) : null}
            {isActive && permissions.canArchive ? (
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
              {t.management.employees.archivedOn}: {day(employee.archivedAt, localeKey)}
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
                  <p className="text-[12px] text-muted">
                    {employee.seq !== null ? employeeNumber(employee.seq) : "—"}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge
                  status={hrStatusKey(employee.status)}
                  label={t.management.statuses[employee.status as keyof typeof t.management.statuses] ?? employee.status}
                />
                <Badge tone="neutral">
                  {t.management.categories[employee.category as keyof typeof t.management.categories] ??
                    employee.category}
                </Badge>
              </div>
            </div>
            <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6 lg:grid-cols-3">
              <Detail label={t.management.fields.department} value={departmentName} />
              <Detail
                label={t.system.users.fields.employee}
                value={
                  employee.userEmail ? (
                    <span>
                      {employee.userEmail} ·{" "}
                      {t.system.users.statuses[
                        employee.userStatus as keyof typeof t.system.users.statuses
                      ] ?? employee.userStatus}
                    </span>
                  ) : (
                    t.system.users.noAccount
                  )
                }
              />
              <Detail label={t.management.fields.position} value={positionName} />
              <Detail
                label={t.management.fields.supervisor}
                value={employee.supervisorName ?? t.management.employees.noSupervisor}
              />
              <Detail label={t.management.fields.hiredAt} value={employee.hiredAt ? formatDay(employee.hiredAt, localeKey) : null} />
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
              {permissions.canCreateContract && isActive ? (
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
                          {contract.seq !== null && contract.startDate
                            ? contractNumber(contract.seq, contract.startDate)
                            : "—"}
                        </Link>
                      </Td>
                      <Td>v{contract.version}</Td>
                      <Td className="whitespace-nowrap">{day(contract.startDate, localeKey)}</Td>
                      <Td className="whitespace-nowrap text-muted">
                        {contract.endDate ? formatDay(contract.endDate, localeKey) : t.management.contracts.noEnd}
                      </Td>
                      <Td>
                        <StatusBadge
                          status={hrStatusKey(contract.status)}
                          label={
                            t.management.statuses[contract.status as keyof typeof t.management.statuses] ??
                            contract.status
                          }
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
                        <span className="block font-medium">
                          {t.management.leaveTypes[request.type as keyof typeof t.management.leaveTypes] ??
                            request.type}
                        </span>
                        <span className="font-mono text-[10.5px] text-muted">
                          {request.seq !== null && request.startDate
                            ? leaveNumber(request.seq, request.startDate)
                            : "—"}
                        </span>
                      </Td>
                      <Td className="whitespace-nowrap text-muted">
                        {day(request.startDate, localeKey)} – {day(request.endDate, localeKey)}
                      </Td>
                      <Td>{request.days}</Td>
                      <Td className="text-muted">{request.requestedByName ?? "—"}</Td>
                      <Td>
                        <StatusBadge
                          status={hrStatusKey(request.status)}
                          label={
                            t.management.statuses[request.status as keyof typeof t.management.statuses] ??
                            request.status
                          }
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
                          {report.seq !== null && report.reportDate
                            ? reportNumber(report.seq, report.reportDate)
                            : "—"}
                        </Link>
                      </Td>
                      <Td className="max-w-[280px] truncate print:overflow-visible print:whitespace-normal print:break-words print:text-clip">
                        {report.workCompleted}
                      </Td>
                      <Td>{report.submittedByName ?? "—"}</Td>
                      <Td>{report.reviewedByName ?? "—"}</Td>
                      <Td>
                        <StatusBadge
                          status={hrStatusKey(report.status)}
                          label={
                            t.management.performance.statuses[
                              report.status as keyof typeof t.management.performance.statuses
                            ] ?? report.status
                          }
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
                    <p className="text-[12.5px] font-semibold text-navy">
                      {t.management.history[event.type as keyof typeof t.management.history] ?? event.type}
                    </p>
                    <p className="mt-0.5 text-[11.5px] text-muted">{event.summary}</p>
                    <p className="mt-0.5 text-[11px] text-muted/80">
                      {day(event.effectiveDate, localeKey)}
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
                          {document.seq !== null ? documentNumber(document.seq) : "—"} ·{" "}
                          {Math.max(1, Math.round(document.size / 1024))} KB ·{" "}
                          {day(document.createdAt, localeKey)}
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
            {permissions.canUploadDocuments && !offline ? (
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
                <dd className="text-right font-medium text-ink">{day(employee.createdAt, localeKey)}</dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-muted">{t.management.employees.registeredBy}</dt>
                <dd className="text-right font-medium text-ink">{employee.createdByName ?? "—"}</dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-muted">{t.management.employees.number}</dt>
                <dd className="text-right font-mono text-[11.5px] font-medium text-ink">
                  {employee.seq !== null ? employeeNumber(employee.seq) : "—"}
                </dd>
              </div>
            </dl>
            <div className="mt-4 flex items-center gap-2 rounded-lg bg-canvas px-3 py-2.5 text-[11.5px] text-muted">
              <UserRound className="h-4 w-4 shrink-0 text-navy" aria-hidden />
              {time(employee.updatedAt, localeKey)}
            </div>
          </section>

          {isActive && permissions.canAddCasual ? (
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
