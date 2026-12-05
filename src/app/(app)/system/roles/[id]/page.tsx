import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Trash2 } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { FlashToast } from "@/components/ui/flash-toast";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { RoleForm } from "@/components/system/role-form";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";
import { permissionGroups } from "@/lib/system/roles";
import { deleteRoleAction } from "../actions";
import { DesktopRoleEditor } from "@/components/system/desktop-admin";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.system.roles.editTitle };
}

export default async function EditRolePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string; saved?: string; error?: string }>;
}) {
  const [{ t, locale }, user, { id }, query] = await Promise.all([
    getDictionary(),
    requireUser(),
    params,
    searchParams,
  ]);
  assertPageAccess(user, ["roles.manage"]);
  const r = t.system.roles;

  const [role, groups] = await Promise.all([
    prisma.role.findUnique({
      where: { id },
      include: {
        permissions: { select: { permissionId: true } },
        _count: { select: { users: true } },
      },
    }),
    permissionGroups(),
  ]);
  if (!role) notFound();
  const locked = role.key === "super_admin";

  const content = (
    <div className="mx-auto max-w-[1000px] space-y-5">
      <PageHeader
        eyebrow={t.system.eyebrow}
        title={locale === "sw" ? role.nameSw : role.name}
        description={role.description ?? r.editBody}
        backHref="/system/roles"
        backLabel={r.backToList}
        actions={
          <Badge tone={role.isSystem ? "navy" : "orange"}>
            {role.isSystem ? r.system : r.custom} · {role._count.users} {r.users}
          </Badge>
        }
      />

      {query.created === "1" ? <FlashToast>{r.created}</FlashToast> : null}
      {query.saved === "1" ? <FlashToast>{r.saved}</FlashToast> : null}
      {query.error === "members" ? <FlashToast tone="error">{r.errors.hasUsers}</FlashToast> : null}

      <RoleForm
        t={t}
        mode="edit"
        groups={groups}
        locked={locked}
        defaults={{
          id: role.id,
          key: role.key,
          name: role.name,
          nameSw: role.nameSw,
          description: role.description ?? "",
          permissionIds: role.permissions.map((entry) => entry.permissionId),
        }}
      />

      {!role.isSystem ? (
        <section className="card">
          <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <div>
              <h2 className="text-[13.5px] font-semibold text-navy">{r.delete}</h2>
              <p className="mt-1 text-[12px] text-muted">{r.deleteHint}</p>
            </div>
            <form action={deleteRoleAction}>
              <input type="hidden" name="id" value={role.id} />
              <button
                type="submit"
                disabled={role._count.users > 0}
                className={buttonClasses({ variant: "danger", size: "sm" })}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden />
                {r.delete}
              </button>
            </form>
          </div>
        </section>
      ) : null}
    </div>
  );

  return (
    <DesktopRoleEditor t={t} locale={locale} mode="edit" roleId={role.id} fallback={content} />
  );
}
