import type { Metadata } from "next";
import { DesktopRoleEditor } from "@/components/system/desktop-admin";
import { getDictionary } from "@/lib/locale";
import { RoleEditPanel } from "./editor";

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
  const [{ t, locale }, { id }] = await Promise.all([getDictionary(), params]);

  return (
    <DesktopRoleEditor
      t={t}
      locale={locale}
      mode="edit"
      roleId={id}
      fallback={<RoleEditPanel id={id} searchParams={searchParams} />}
    />
  );
}
