import { getDictionary } from "@/lib/locale";
import { RouteModal } from "@/components/ui/route-modal";
import { DesktopRoleEditor } from "@/components/system/desktop-admin";
import { RoleEditPanel } from "@/app/(app)/system/roles/[id]/editor";

export default async function ModalEditRolePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [{ t, locale }, { id }] = await Promise.all([getDictionary(), params]);
  return (
    <RouteModal title={t.system.roles.editTitle} closeLabel={t.common.cancel}>
      <DesktopRoleEditor
        t={t}
        locale={locale}
        mode="edit"
        roleId={id}
        embedded
        returnHref="/system/roles"
        fallback={<RoleEditPanel id={id} embedded />}
      />
    </RouteModal>
  );
}
