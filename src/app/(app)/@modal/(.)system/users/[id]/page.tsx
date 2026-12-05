import { getDictionary } from "@/lib/locale";
import { RouteModal } from "@/components/ui/route-modal";
import { DesktopUserEditor } from "@/components/system/desktop-admin";
import { UserEditPanel } from "@/app/(app)/system/users/[id]/editor";

export default async function ModalEditUserPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [{ t, locale }, { id }] = await Promise.all([getDictionary(), params]);
  return (
    <RouteModal title={t.system.users.editTitle} closeLabel={t.common.cancel} size="xl">
      <DesktopUserEditor
        t={t}
        locale={locale}
        userId={id}
        embedded
        returnHref="/system/users"
        fallback={<UserEditPanel id={id} embedded />}
      />
    </RouteModal>
  );
}
