import type { Metadata } from "next";
import { Bell, CheckCheck } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClasses } from "@/components/ui/button";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { formatDayTime } from "@/lib/hr/format";
import { markAllNotificationsReadAction } from "@/app/(app)/actions";
import {
  DesktopOnlineOnly,
  DesktopStaleNotice,
} from "@/components/system/desktop-online";
import { markNotificationReadAction } from "@/app/(app)/system/actions";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.system.notifications.title };
}

export default async function NotificationsPage() {
  const [{ t, locale }, user] = await Promise.all([getDictionary(), requireUser()]);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const n = t.system.notifications;

  const notifications = await prisma.notification.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
  });
  const unread = notifications.filter((item) => !item.readAt).length;

  return (
    <div className="mx-auto max-w-[900px] space-y-5">
      <ReportPageHeader
        eyebrow={t.system.eyebrow}
        title={n.title}
        printTitle={n.title}
        printLabel={t.common.print}
        printPeriod={locale === "sw" ? "Kipindi: Zote" : "Period: All periods"}
        description={n.body}
        backHref="/dashboard"
        backLabel={t.system.back}
        actions={
          unread > 0 ? (
            <DesktopOnlineOnly>
              <form action={markAllNotificationsReadAction}>
                <button type="submit" className={buttonClasses({ variant: "secondary" })}>
                  <CheckCheck className="h-4 w-4" aria-hidden />
                  {n.markAll}
                </button>
              </form>
            </DesktopOnlineOnly>
          ) : (
            <Badge tone="neutral">{n.all}</Badge>
          )
        }
      />

      <DesktopStaleNotice message={n.offlineNote} />

      {unread > 0 ? (
        <p className="text-[12px] text-muted">
          <span className="font-semibold text-orange-700">{unread}</span> {n.unreadCount}
        </p>
      ) : null}

      <section className="card overflow-hidden">
        {notifications.length === 0 ? (
          <EmptyState icon={Bell} title={n.empty} body={n.emptyBody} />
        ) : (
          <ul className="divide-y divide-line">
            {notifications.map((item) => (
              <li
                key={item.id}
                className={cn("flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-start", !item.readAt && "bg-orange-50/40")}
              >
                <span
                  className={cn(
                    "mt-1.5 hidden h-1.5 w-1.5 shrink-0 rounded-full sm:block",
                    item.readAt ? "bg-line" : "bg-orange-600",
                  )}
                  aria-hidden
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-[13px] font-semibold text-navy">{item.title}</p>
                    <Badge tone={item.readAt ? "neutral" : "orange"}>
                      {item.readAt ? n.read : n.unread}
                    </Badge>
                  </div>
                  {item.body ? (
                    <p className="mt-1 text-[12.5px] leading-5 text-muted">{item.body}</p>
                  ) : null}
                  <p className="mt-1.5 text-[10.5px] font-medium text-muted/80">
                    {formatDayTime(item.createdAt, localeKey)}
                  </p>
                </div>
                {!item.readAt ? (
                  <DesktopOnlineOnly>
                    <form action={markNotificationReadAction} className="shrink-0 print:hidden">
                      <input type="hidden" name="id" value={item.id} />
                      <button
                        type="submit"
                        className="text-[11.5px] font-semibold text-orange-700 hover:underline"
                      >
                        {n.markRead}
                      </button>
                    </form>
                  </DesktopOnlineOnly>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
