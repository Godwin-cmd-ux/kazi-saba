import { notFound } from "next/navigation";
import { KeyRound } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { FlashToast } from "@/components/ui/flash-toast";
import { UserForm } from "@/components/system/user-form";
import { PasswordResetForm } from "@/components/system/password-reset-form";
import { DesktopServerOnly } from "@/components/system/desktop-online";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";
import { assignableRoleOptions } from "@/lib/system/roles";
import { employeeNumber } from "@/lib/hr/format";

/** The account editor, with the page header and flash only on the full page. */
export async function UserEditPanel({
  id,
  embedded = false,
  searchParams,
}: {
  id: string;
  embedded?: boolean;
  searchParams?: Promise<{ created?: string; saved?: string }>;
}) {
  const [{ t, locale }, user, query] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams ?? Promise.resolve({} as { created?: string; saved?: string }),
  ]);
  assertPageAccess(user, ["users.manage"]);
  const u = t.system.users;

  const [target, roles] = await Promise.all([
    prisma.user.findUnique({
      where: { id },
      include: {
        roles: { select: { roleId: true } },
        employee: { select: { id: true, fullName: true, seq: true } },
      },
    }),
    assignableRoleOptions(),
  ]);
  if (!target) notFound();

  return (
    <div className={embedded ? "space-y-5" : "mx-auto max-w-[900px] space-y-5"}>
      {embedded ? null : (
        <PageHeader
          eyebrow={t.system.eyebrow}
          title={target.fullName}
          description={u.editBody}
          backHref="/system/users"
          backLabel={u.backToList}
        />
      )}

      {!embedded && query.created === "1" ? <FlashToast>{u.created}</FlashToast> : null}
      {!embedded && query.saved === "1" ? <FlashToast>{u.saved}</FlashToast> : null}
      {!embedded && query.saved === "reset" ? <FlashToast>{u.resetDone}</FlashToast> : null}

      <UserForm
        t={t}
        locale={locale}
        roles={roles}
        mode="edit"
        modal={embedded}
        isSelf={target.id === user.id}
        defaults={{
          id: target.id,
          fullName: target.fullName,
          email: target.email,
          phone: target.phone ?? "",
          employeeNumber: target.employeeNumber ?? "",
          status: target.status,
          roleIds: target.roles.map((role) => role.roleId),
          employee: target.employee
            ? {
                id: target.employee.id,
                fullName: target.employee.fullName,
                employeeNumber: employeeNumber(target.employee.seq),
              }
            : null,
        }}
      />

      <section className="card">
        <div className="border-b border-line px-5 py-3.5 sm:px-6">
          <h2 className="flex items-center gap-2 text-[13.5px] font-semibold text-navy">
            <KeyRound className="h-4 w-4 text-muted" aria-hidden />
            {u.resetTitle}
          </h2>
          <p className="mt-1 text-[12px] text-muted">{u.resetBody}</p>
        </div>
        <div className="p-5 sm:p-6">
          <DesktopServerOnly message={u.resetNeedsConnection}>
            <PasswordResetForm t={t} userId={target.id} />
          </DesktopServerOnly>
        </div>
      </section>
    </div>
  );
}
