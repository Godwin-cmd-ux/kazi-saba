import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { UserForm } from "@/components/system/user-form";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.system.users.createTitle };
}

export default async function NewUserPage() {
  const [{ t, locale }, user, roles] = await Promise.all([
    getDictionary(),
    requireUser(),
    prisma.role.findMany({
      select: { id: true, key: true, name: true, nameSw: true },
      orderBy: { name: "asc" },
    }),
  ]);
  assertPageAccess(user, ["users.manage"]);

  return (
    <div className="mx-auto max-w-[900px] space-y-5">
      <PageHeader
        eyebrow={t.system.eyebrow}
        title={t.system.users.createTitle}
        description={t.system.users.createBody}
        backHref="/system/users"
        backLabel={t.system.users.backToList}
      />
      <UserForm t={t} locale={locale} roles={roles} mode="create" />
    </div>
  );
}
