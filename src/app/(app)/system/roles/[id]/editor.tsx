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

/** The role profile editor, with the page header only on the full page. */
export async function RoleEditPanel({
  id,
  embedded = false,
  searchParams,
}: {
  id: string;
  embedded?: boolean;
  searchParams?: Promise<{ created?: string; saved?: string; error?: string }>;
}) {
  const [{ t, locale }, user, query] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams ?? Promise.resolve({} as { created?: string; saved?: string; error?: string }),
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

  return (
    <div className={embedded ? "space-y-5" : "mx-auto max-w-[1000px] space-y-5"}>
      {embedded ? null : (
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
      )}

      {!embedded && query.created === "1" ? <FlashToast>{r.created}</FlashToast> : null}
      {!embedded && query.saved === "1" ? <FlashToast>{r.saved}</FlashToast> : null}
      {!embedded && query.error === "members" ? (
        <FlashToast tone="error">{r.errors.hasUsers}</FlashToast>
      ) : null}

      <RoleForm
        t={t}
        mode="edit"
        modal={embedded}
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
}
