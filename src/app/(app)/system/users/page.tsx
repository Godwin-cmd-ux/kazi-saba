import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { Plus, UserPlus, Users2 } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Input, Select } from "@/components/ui/field";
import { StatusBadge, type StatusKey } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { FlashToast } from "@/components/ui/flash-toast";
import { buttonClasses } from "@/components/ui/button";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";
import { assignableRoleOptions } from "@/lib/system/roles";
import { DesktopUsersPanel } from "@/components/system/desktop-admin";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.system.users.title };
}

const PAGE_SIZE = 12;
const STATUS_BADGE: Record<"ACTIVE" | "INVITED" | "SUSPENDED", StatusKey> = {
  ACTIVE: "active",
  INVITED: "pending",
  SUSPENDED: "inactive",
};

const dateTime = (locale: string, value: Date | null) =>
  value
    ? new Intl.DateTimeFormat(locale === "sw" ? "sw-TZ" : "en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Africa/Dar_es_Salaam",
      }).format(value)
    : null;

export default async function UsersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; role?: string; status?: string; page?: string; created?: string; saved?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["users.manage"]);
  const u = t.system.users;

  const query = (params.q ?? "").trim();
  const statusParam =
    params.status === "ACTIVE" || params.status === "INVITED" || params.status === "SUSPENDED"
      ? params.status
      : undefined;
  const page = Math.max(1, Number(params.page) || 1);
  const print = params.print === "1";

  const where: Prisma.UserWhereInput = {
    ...(statusParam ? { status: statusParam } : {}),
    ...(params.role ? { roles: { some: { role: { key: params.role } } } } : {}),
    ...(query
      ? {
          OR: [
            { fullName: { contains: query, mode: "insensitive" } },
            { email: { contains: query, mode: "insensitive" } },
            { phone: { contains: query, mode: "insensitive" } },
            { employeeNumber: { contains: query, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const roles = await assignableRoleOptions();
  const users = await prisma.user.findMany({
    where,
    include: {
      roles: { include: { role: { select: { key: true, name: true, nameSw: true } } } },
      department: { select: { name: true, nameSw: true } },
    },
    orderBy: [{ status: "asc" }, { fullName: "asc" }],
    skip: print ? 0 : (page - 1) * PAGE_SIZE,
    take: print ? undefined : PAGE_SIZE,
  });
  const total = await prisma.user.count({ where });
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const selectedRole = roles.find((role) => role.key === params.role);
  const filterLabels = [
    query ? `${u.searchPlaceholder}: ${query}` : "",
    params.role ? `${u.allRoles}: ${selectedRole ? locale === "sw" ? selectedRole.nameSw : selectedRole.name : params.role}` : "",
    `${u.allStatuses}: ${statusParam ? u.statuses[statusParam] : t.common.all}`,
  ];

  const content = (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPageHeader
        eyebrow={t.system.eyebrow}
        title={u.title}
        printTitle={u.title}
        printLabel={t.common.print}
        printFilters={filterLabels}
        description={u.body}
        backHref="/dashboard"
        backLabel={t.system.back}
        actions={
          <Link href="/system/users/new" className={buttonClasses()}>
            <Plus className="h-4 w-4" aria-hidden />
            {u.newUser}
          </Link>
        }
      />

      {params.created === "1" ? <FlashToast>{u.created}</FlashToast> : null}
      {params.saved === "1" ? <FlashToast>{u.saved}</FlashToast> : null}
      {params.saved === "reset" ? <FlashToast>{u.resetDone}</FlashToast> : null}

      <form method="get" className="print-hidden card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5">
        <Input
          name="q"
          defaultValue={query}
          placeholder={u.searchPlaceholder}
          aria-label={u.searchPlaceholder}
          className="sm:max-w-xs"
        />
        <Select name="role" defaultValue={params.role ?? ""} aria-label={u.allRoles} className="sm:w-56">
          <option value="">{u.allRoles}</option>
          {roles.map((role) => (
            <option key={role.key} value={role.key}>
              {locale === "sw" ? role.nameSw : role.name}
            </option>
          ))}
        </Select>
        <Select name="status" defaultValue={statusParam ?? ""} aria-label={u.allStatuses} className="sm:w-44">
          <option value="">{u.allStatuses}</option>
          <option value="ACTIVE">{u.statuses.ACTIVE}</option>
          <option value="INVITED">{u.statuses.INVITED}</option>
          <option value="SUSPENDED">{u.statuses.SUSPENDED}</option>
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/system/users" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{total}</span> {u.total}
        </p>
      </form>

      <section className="card overflow-hidden">
        {users.length === 0 ? (
          <EmptyState icon={Users2} title={u.empty} body={u.emptyBody} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[960px]">
                <thead>
                  <tr>
                    <Th>{u.columns.user}</Th>
                    <Th>{u.columns.roles}</Th>
                    <Th>{u.columns.status}</Th>
                    <Th>{u.columns.lastLogin}</Th>
                    <Th align="right" className="print-hidden">{u.columns.actions}</Th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((row) => (
                    <Tr key={row.id}>
                      <Td>
                        <span className="font-semibold text-navy">{row.fullName}</span>
                        <p className="mt-0.5 text-[11.5px] text-muted">
                          {row.email}
                          {row.department
                            ? ` · ${locale === "sw" ? row.department.nameSw : row.department.name}`
                            : ""}
                        </p>
                      </Td>
                      <Td>
                        <div className="flex flex-wrap gap-1">
                          {row.roles.map(({ role }) => (
                            <span
                              key={role.key}
                              className="rounded-full bg-canvas px-2 py-0.5 text-[10.5px] font-semibold text-muted ring-1 ring-inset ring-line"
                            >
                              {locale === "sw" ? role.nameSw : role.name}
                            </span>
                          ))}
                        </div>
                      </Td>
                      <Td>
                        <StatusBadge status={STATUS_BADGE[row.status]} label={u.statuses[row.status]} />
                      </Td>
                      <Td className="text-muted">{dateTime(locale, row.lastLoginAt) ?? u.never}</Td>
                      <Td align="right" className="print-hidden">
                        <Link
                          href={`/system/users/${row.id}`}
                          className={buttonClasses({ variant: "secondary", size: "sm" })}
                        >
                          {u.manage}
                        </Link>
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {users.map((row) => (
                <li key={row.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-[13.5px] font-semibold text-navy">{row.fullName}</p>
                      <p className="mt-0.5 truncate text-[11.5px] text-muted">{row.email}</p>
                    </div>
                    <StatusBadge status={STATUS_BADGE[row.status]} label={u.statuses[row.status]} />
                  </div>
                  <p className="mt-2 text-[11.5px] text-muted">
                    {row.roles.map(({ role }) => (locale === "sw" ? role.nameSw : role.name)).join(" · ") ||
                      "—"}
                  </p>
                  <Link
                    href={`/system/users/${row.id}`}
                    className={buttonClasses({ variant: "secondary", size: "sm", className: "mt-3" })}
                  >
                    <UserPlus className="h-3.5 w-3.5" aria-hidden />
                    {u.manage}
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
            basePath="/system/users"
            params={{ q: query, role: params.role, status: statusParam ?? "" }}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        ) : null}
      </section>
    </div>
  );

  // The desktop client renders the same screen from its local snapshot; the
  // website (no bridge) keeps this server-rendered page unchanged.
  return (
    <DesktopUsersPanel t={t} locale={locale} fallback={content} />
  );
}
