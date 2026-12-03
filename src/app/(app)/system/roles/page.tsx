import type { Metadata } from "next";
import Link from "next/link";
import { Plus, ShieldCheck, Trash2 } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { FlashToast } from "@/components/ui/flash-toast";
import { buttonClasses } from "@/components/ui/button";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";
import { deleteRoleAction } from "./actions";
import { DesktopRolesPanel } from "@/components/system/desktop-admin";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.system.roles.title };
}

export default async function RolesPage({
  searchParams,
}: {
  searchParams: Promise<{ deleted?: string; error?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["roles.manage"]);
  const r = t.system.roles;

  const roles = await prisma.role.findMany({
    include: { _count: { select: { users: true, permissions: true } } },
    orderBy: [{ isSystem: "desc" }, { name: "asc" }],
  });

  const content = (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <ReportPageHeader
        eyebrow={t.system.eyebrow}
        title={r.title}
        printTitle={r.title}
        printLabel={t.common.print}
        description={r.body}
        backHref="/dashboard"
        backLabel={t.system.back}
        actions={
          <Link href="/system/roles/new" className={buttonClasses()}>
            <Plus className="h-4 w-4" aria-hidden />
            {r.newRole}
          </Link>
        }
      />

      {params.deleted === "1" ? <FlashToast>{r.deleted}</FlashToast> : null}
      {params.error === "system" ? <FlashToast tone="error">{r.errors.system}</FlashToast> : null}
      {params.error === "denied" ? <FlashToast tone="error">{r.errors.denied}</FlashToast> : null}
      {params.error === "missing" ? <FlashToast tone="error">{r.errors.notFound}</FlashToast> : null}

      <section className="card overflow-hidden">
        {roles.length === 0 ? (
          <EmptyState icon={ShieldCheck} title={r.empty} body={r.emptyBody} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[860px]">
                <thead>
                  <tr>
                    <Th>{r.fields.name}</Th>
                    <Th>{r.fields.key}</Th>
                    <Th align="right">{r.users}</Th>
                    <Th align="right">{r.permissions}</Th>
                    <Th align="right" className="print-hidden">{t.common.actions}</Th>
                  </tr>
                </thead>
                <tbody>
                  {roles.map((role) => (
                    <Tr key={role.id}>
                      <Td>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-navy">
                            {locale === "sw" ? role.nameSw : role.name}
                          </span>
                          <Badge tone={role.isSystem ? "navy" : "orange"}>
                            {role.isSystem ? r.system : r.custom}
                          </Badge>
                        </div>
                        {role.description ? (
                          <p className="mt-0.5 max-w-xl text-[11.5px] text-muted">{role.description}</p>
                        ) : null}
                      </Td>
                      <Td className="font-mono text-[11.5px] text-muted">{role.key}</Td>
                      <Td align="right" className="font-semibold text-navy">
                        {role._count.users}
                      </Td>
                      <Td align="right" className="font-semibold text-navy">
                        {role._count.permissions}
                      </Td>
                      <Td align="right" className="print-hidden">
                        <div className="flex items-center justify-end gap-2">
                          {!role.isSystem && role._count.users === 0 ? (
                            <form action={deleteRoleAction}>
                              <input type="hidden" name="id" value={role.id} />
                              <button
                                type="submit"
                                className={buttonClasses({ variant: "ghost", size: "sm" })}
                                aria-label={`${r.delete} ${role.name}`}
                              >
                                <Trash2 className="h-3.5 w-3.5 text-danger" aria-hidden />
                              </button>
                            </form>
                          ) : null}
                          <Link
                            href={`/system/roles/${role.id}`}
                            className={buttonClasses({ variant: "secondary", size: "sm" })}
                          >
                            {t.common.edit}
                          </Link>
                        </div>
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {roles.map((role) => (
                <li key={role.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-[13.5px] font-semibold text-navy">
                        {locale === "sw" ? role.nameSw : role.name}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-muted">{role.key}</p>
                    </div>
                    <Badge tone={role.isSystem ? "navy" : "orange"}>
                      {role.isSystem ? r.system : r.custom}
                    </Badge>
                  </div>
                  <p className="mt-2 flex items-center gap-3 text-[11.5px] text-muted">
                    <span>
                      {role._count.users} {r.users}
                    </span>
                    <span>
                      {role._count.permissions} {r.permissions}
                    </span>
                  </p>
                  <Link
                    href={`/system/roles/${role.id}`}
                    className={buttonClasses({ variant: "secondary", size: "sm", className: "mt-3" })}
                  >
                    {t.common.edit}
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <p className="print-hidden text-[12px] text-muted">{r.deleteHint}</p>
    </div>
  );

  return (
    <DesktopRolesPanel t={t} locale={locale} fallback={content} />
  );
}
