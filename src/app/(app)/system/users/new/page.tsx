import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { UserForm } from "@/components/system/user-form";
import { requireUser } from "@/lib/auth/session";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";
import { assignableRoleOptions } from "@/lib/system/roles";
import { prisma } from "@/lib/db";
import { employeeNumber } from "@/lib/hr/format";
import { DesktopServerOnly } from "@/components/system/desktop-online";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.system.users.createTitle };
}

export default async function NewUserPage() {
  const [{ t, locale }, user, roles, employees] = await Promise.all([
    getDictionary(),
    requireUser(),
    assignableRoleOptions(),
    prisma.employee.findMany({
      where: { status: "ACTIVE", user: null },
      orderBy: { fullName: "asc" },
      select: { id: true, seq: true, fullName: true },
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
      <DesktopServerOnly message={t.system.users.createNeedsConnection}>
        <UserForm
          t={t}
          locale={locale}
          roles={roles}
          employees={employees.map((employee) => ({
            id: employee.id,
            label: `${employee.fullName} · ${employeeNumber(employee.seq)}`,
          }))}
          mode="create"
        />
      </DesktopServerOnly>
    </div>
  );
}
