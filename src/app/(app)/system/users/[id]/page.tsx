import type { Metadata } from "next";
import { DesktopUserEditor } from "@/components/system/desktop-admin";
import { getDictionary } from "@/lib/locale";
import { UserEditPanel } from "./editor";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.system.users.editTitle };
}

export default async function EditUserPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string; saved?: string }>;
}) {
  const [{ t, locale }, { id }] = await Promise.all([getDictionary(), params]);

  return (
    <DesktopUserEditor
      t={t}
      locale={locale}
      userId={id}
      fallback={<UserEditPanel id={id} searchParams={searchParams} />}
    />
  );
}
