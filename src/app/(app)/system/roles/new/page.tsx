import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { RoleForm } from "@/components/system/role-form";
import { requireUser } from "@/lib/auth/session";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";
import { permissionGroups } from "@/lib/system/roles";
import { DesktopRoleEditor } from "@/components/system/desktop-admin";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.system.roles.createTitle };
}

export default async function NewRolePage() {
  const [{ t, locale }, user, groups] = await Promise.all([
    getDictionary(),
    requireUser(),
    permissionGroups(),
  ]);
  assertPageAccess(user, ["roles.manage"]);

  const content = (
    <div className="mx-auto max-w-[1000px] space-y-5">
      <PageHeader
        eyebrow={t.system.eyebrow}
        title={t.system.roles.createTitle}
        description={t.system.roles.createBody}
        backHref="/system/roles"
        backLabel={t.system.roles.backToList}
      />
      <RoleForm t={t} mode="create" groups={groups} />
    </div>
  );

  return (
    <DesktopRoleEditor t={t} locale={locale} mode="create" fallback={content} />
  );
}
