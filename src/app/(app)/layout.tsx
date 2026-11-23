import type { Metadata } from "next";
import { AppShell } from "@/components/shell/app-shell";
import type { ShellNotification } from "@/components/shell/types";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { initials } from "@/lib/utils";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function AuthenticatedLayout({ children }: { children: React.ReactNode }) {
  const [{ t, locale }, user] = await Promise.all([getDictionary(), requireUser()]);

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
    <AppShell
      t={t}
      locale={locale}
      permissions={user.permissions}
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
  );
}
