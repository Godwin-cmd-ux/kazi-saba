import type { Metadata } from "next";
import { AppShell } from "@/components/shell/app-shell";
import type { ShellNotification } from "@/components/shell/types";
import { AutoFilter } from "@/components/ui/auto-filter";
import { OfflineRegistration } from "@/components/desktop/offline-registration";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { isDepartmentalEmployee } from "@/lib/hr/departments";
import { getDictionary } from "@/lib/locale";
import { initials } from "@/lib/utils";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function AuthenticatedLayout({
  children,
  modal,
}: {
  children: React.ReactNode;
  /** Intercepted edit routes, shown as a centered dialog over the page. */
  modal: React.ReactNode;
}) {
  const [{ t, locale }, user] = await Promise.all([getDictionary(), requireUser()]);
  const employeeWorkflows = Boolean(
    user.employee?.status === "ACTIVE" &&
      isDepartmentalEmployee(user.employee.department.code),
  );

  const notifications = await prisma.notification.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    take: 8,
    select: { id: true, title: true, body: true, type: true, createdAt: true, readAt: true },
  });

  const shellNotifications: ShellNotification[] = notifications.map((item) => ({
    id: item.id,
    title: item.title,
    body: item.body,
    type: item.type,
    createdAt: item.createdAt.toISOString(),
    readAt: item.readAt ? item.readAt.toISOString() : null,
  }));

  return (
    <>
      <AutoFilter />
      <OfflineRegistration />
      <AppShell
        t={t}
        locale={locale}
        permissions={user.permissions}
        roleKeys={user.roles.map((role) => role.key)}
        employeeWorkflows={employeeWorkflows}
        notifications={shellNotifications}
        user={{
          fullName: user.fullName,
          email: user.email,
          initials: initials(user.fullName),
          department: user.department
            ? locale === "sw"
              ? user.department.nameSw
              : user.department.name
            : null,
          roles: user.roles.map((role) => ({ name: role.name, nameSw: role.nameSw })),
          permissionCount: user.permissions.length,
        }}
      >
        {children}
      </AppShell>
      {modal}
    </>
  );
}
