import type { Metadata } from "next";
import Link from "next/link";
import { Eye, Plus, Search, Users } from "lucide-react";
import type { Prisma } from "@prisma/client";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Input, Select } from "@/components/ui/field";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { employeeNumber, formatDay, hrStatusKey } from "@/lib/hr/format";
import { EMPLOYEE_DEPARTMENT_CODES } from "@/lib/hr/departments";
import { buttonClasses } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.employees.title };
}

const PAGE_SIZE = 12;

export default async function EmployeesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; department?: string; position?: string; status?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["management.employees.view"]);

  const q = (params.q ?? "").trim();
  const departmentId = params.department ?? "";
  const positionId = params.position ?? "";
  const status = params.status === "ALL" || params.status === "ARCHIVED" ? params.status : "ACTIVE";
  const page = Math.max(1, Number(params.page) || 1);
  const print = params.print === "1";

  const seqMatch =
    /^ks[- ]?emp[- ]?0*(\d+)$/i.exec(q)?.[1] ?? (/^0*\d+$/.test(q) ? q.replace(/^0+/, "") : null);

  const where: Prisma.EmployeeWhereInput = {};
  if (status !== "ALL") where.status = status === "ARCHIVED" ? "ARCHIVED" : "ACTIVE";
  if (departmentId) where.departmentId = departmentId;
  if (positionId) where.positionId = positionId;
  if (q) {
    where.OR = [
      { fullName: { contains: q, mode: "insensitive" } },
      { phone: { contains: q } },
      { email: { contains: q, mode: "insensitive" } },
      ...(seqMatch ? [{ seq: Number(seqMatch) }] : []),
    ];
  }

  const [employees, total, departments, positions] = await Promise.all([
    prisma.employee.findMany({
      where,
      include: {
        department: true,
        position: true,
      },
      orderBy: [{ status: "asc" }, { fullName: "asc" }],
      skip: print ? 0 : (page - 1) * PAGE_SIZE,
      take: print ? undefined : PAGE_SIZE,
    }),
    prisma.employee.count({ where }),
    prisma.department.findMany({
      where: { code: { in: [...EMPLOYEE_DEPARTMENT_CODES] } },
      orderBy: { sortOrder: "asc" },
    }),
    prisma.position.findMany({ orderBy: { title: "asc" } }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const canCreate = canDo(user, "management.employees.create");
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const filterParams = { q, department: departmentId, position: positionId, status, page: String(page) };
  const filterLabels = [
    q ? `${t.management.fields.search}: ${q}` : "",
    departmentId
      ? `${t.management.fields.department}: ${locale === "sw" ? departments.find((item) => item.id === departmentId)?.nameSw : departments.find((item) => item.id === departmentId)?.name}`
      : "",
    positionId
      ? `${t.management.fields.position}: ${positions.find((item) => item.id === positionId)?.title}`
      : "",
    `${t.management.fields.status}: ${status === "ALL" ? t.common.all : t.management.statuses[status]}`,
  ].filter((label): label is string => Boolean(label));

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <ReportPageHeader
        eyebrow={t.management.eyebrow}
        title={t.management.employees.title}
        printTitle={t.management.employees.title}
        printLabel={t.common.print}
        printFilters={filterLabels}
        description={t.management.employees.body}
        actions={
          canCreate ? (
            <Link href="/management/employees/new" className={buttonClasses()}>
              <Plus className="h-4 w-4" aria-hidden />
              {t.management.employees.new}
            </Link>
          ) : null
        }
      />

      <form method="get" className="print-hidden card flex flex-col gap-3 p-4 sm:p-5">
        <div className="grid gap-3 lg:grid-cols-[1fr_200px_200px_160px_auto]">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted/60"
              aria-hidden
            />
            <Input
              name="q"
              defaultValue={q}
              placeholder={t.management.fields.search}
              className="pl-9"
              aria-label={t.management.fields.search}
            />
          </div>
          <Select name="department" defaultValue={departmentId} aria-label={t.management.fields.department}>
            <option value="">{t.management.fields.allDepartments}</option>
            {departments.map((department) => (
              <option key={department.id} value={department.id}>
                {locale === "sw" ? department.nameSw : department.name}
              </option>
            ))}
          </Select>
          <Select name="position" defaultValue={positionId} aria-label={t.management.fields.position}>
            <option value="">{t.management.fields.allPositions}</option>
            {positions.map((position) => (
              <option key={position.id} value={position.id}>
                {locale === "sw" && position.titleSw ? position.titleSw : position.title}
              </option>
            ))}
          </Select>
          <Select name="status" defaultValue={status} aria-label={t.management.fields.status}>
            <option value="ACTIVE">{t.management.statuses.ACTIVE}</option>
            <option value="ARCHIVED">{t.management.statuses.ARCHIVED}</option>
            <option value="ALL">{t.common.all}</option>
          </Select>
          <div className="flex items-center gap-2">
            <button type="submit" className={buttonClasses({ variant: "navy" })}>
              {t.common.apply}
            </button>
            <Link href="/management/employees" className={buttonClasses({ variant: "secondary" })}>
              {t.common.clear}
            </Link>
          </div>
        </div>
      </form>

      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3.5">
          <p className="text-[12.5px] text-muted">
            <span className="font-semibold text-navy">{total}</span> {t.management.employees.results}
          </p>
          <Badge tone={status === "ARCHIVED" ? "neutral" : "success"} dot>
            {status === "ALL"
              ? t.common.all
              : status === "ARCHIVED"
                ? t.management.statuses.ARCHIVED
                : t.management.statuses.ACTIVE}
          </Badge>
        </div>

        {employees.length === 0 ? (
          <EmptyState
            icon={Users}
            title={t.management.employees.noResults}
            action={
              print ? null : (
                <Link href="/management/employees" className={buttonClasses({ variant: "secondary", size: "sm" })}>
                  {t.management.employees.clear}
                </Link>
              )
            }
          />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table>
                <thead>
                  <tr>
                    <Th>{t.management.employees.number}</Th>
                    <Th>{t.management.fields.fullName}</Th>
                    <Th>{t.management.fields.department}</Th>
                    <Th>{t.management.fields.position}</Th>
                    <Th>{t.management.fields.category}</Th>
                    <Th>{t.management.fields.hiredAt}</Th>
                    <Th>{t.management.fields.status}</Th>
                    <Th align="right" className="print-hidden">{t.common.actions}</Th>
                  </tr>
                </thead>
                <tbody>
                  {employees.map((employee) => (
                    <Tr key={employee.id}>
                      <Td className="font-mono text-[11.5px] text-muted">{employeeNumber(employee.seq)}</Td>
                      <Td>
                        <Link
                          href={`/management/employees/${employee.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {employee.fullName}
                        </Link>
                        <span className="block text-[11px] text-muted">{employee.phone}</span>
                      </Td>
                      <Td>{locale === "sw" ? employee.department.nameSw : employee.department.name}</Td>
                      <Td className="text-muted">
                        {employee.position
                          ? locale === "sw" && employee.position.titleSw
                            ? employee.position.titleSw
                            : employee.position.title
                          : "—"}
                      </Td>
                      <Td>
                        <Badge tone="neutral">{t.management.categories[employee.category]}</Badge>
                      </Td>
                      <Td className="whitespace-nowrap text-muted">{formatDay(employee.hiredAt, localeKey)}</Td>
                      <Td>
                        <StatusBadge status={hrStatusKey(employee.status)} label={t.management.statuses[employee.status]} />
                      </Td>
                      <Td align="right" className="print-hidden">
                        <Link
                          href={`/management/employees/${employee.id}`}
                          className={buttonClasses({ variant: "ghost", size: "sm" })}
                          aria-label={`${t.management.employees.viewProfile}: ${employee.fullName}`}
                        >
                          <Eye className="h-4 w-4" aria-hidden />
                          {t.management.employees.viewProfile}
                        </Link>
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {employees.map((employee) => (
                <li key={employee.id}>
                  <Link href={`/management/employees/${employee.id}`} className="block px-5 py-4 hover:bg-canvas/50">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-[13.5px] font-semibold text-navy">{employee.fullName}</p>
                        <p className="mt-0.5 text-[11.5px] text-muted">
                          {employeeNumber(employee.seq)} · {employee.phone}
                        </p>
                      </div>
                      <StatusBadge status={hrStatusKey(employee.status)} label={t.management.statuses[employee.status]} />
                    </div>
                    <p className="mt-2 text-[11.5px] text-muted">
                      {locale === "sw" ? employee.department.nameSw : employee.department.name} ·{" "}
                      {t.management.categories[employee.category]}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}

        {!print ? (
          <Pagination
            page={page}
            totalPages={totalPages}
            basePath="/management/employees"
            params={filterParams}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        ) : null}
      </section>
    </div>
  );
}
