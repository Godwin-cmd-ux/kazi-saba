import type { Metadata } from "next";
import type { Prisma } from "@prisma/client";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { EMPLOYEE_DEPARTMENT_CODES } from "@/lib/hr/departments";
import { EmployeesView, type EmployeeListRow } from "@/components/hr/employees-view";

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

  const rows: EmployeeListRow[] = employees.map((employee) => ({
    id: employee.id,
    seq: employee.seq,
    fullName: employee.fullName,
    phone: employee.phone,
    email: employee.email,
    category: employee.category,
    departmentId: employee.departmentId,
    positionId: employee.positionId,
    departmentName: employee.department.name,
    departmentNameSw: employee.department.nameSw,
    positionTitle: employee.position?.title ?? null,
    positionTitleSw: employee.position?.titleSw ?? null,
    hiredAt: employee.hiredAt.toISOString(),
    status: employee.status,
  }));

  return (
    <EmployeesView
      t={t}
      locale={locale}
      initialEmployees={rows}
      initialTotal={total}
      initialPage={page}
      initialFilters={{ q, department: departmentId, position: positionId, status, page }}
      departments={departments.map((department) => ({
        id: department.id,
        label: locale === "sw" ? department.nameSw : department.name,
      }))}
      positions={positions.map((position) => ({
        id: position.id,
        label: locale === "sw" && position.titleSw ? position.titleSw : position.title,
      }))}
      canCreate={canDo(user, "management.employees.create")}
    />
  );
}
