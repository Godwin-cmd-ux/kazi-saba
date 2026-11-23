"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell, CheckCheck } from "lucide-react";
import type { Dictionary } from "@/i18n";
import type { ShellNotification } from "@/components/shell/types";
import { markAllNotificationsReadAction } from "@/app/(app)/actions";
import { cn, formatDateTime } from "@/lib/utils";

export function NotificationsMenu({
  t,
  notifications,
  locale,
}: {
  t: Dictionary;
  notifications: ShellNotification[];
  locale: string;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const unread = notifications.filter((item) => !item.readAt).length;

  useEffect(() => {
    function handleClick(event: MouseEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-label={`${t.shell.notifications}${unread > 0 ? ` (${unread} ${t.shell.unread})` : ""}`}
        className="relative grid h-9 w-9 place-items-center rounded-lg text-muted transition-colors hover:bg-canvas hover:text-navy"
      >
        <Bell className="h-[18px] w-[18px]" aria-hidden />
        {unread > 0 && (
          <span className="absolute right-1.5 top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-orange-600 px-1 text-[9px] font-bold text-white ring-2 ring-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open ? (
        <div className="absolute right-0 top-[calc(100%+10px)] z-50 w-[340px] animate-fade-in overflow-hidden rounded-xl border border-line bg-white shadow-raised">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <p className="text-[13px] font-semibold text-navy">{t.shell.notifications}</p>
            {unread > 0 && (
              <form action={markAllNotificationsReadAction}>
                <button
                  type="submit"
                  className="flex items-center gap-1 text-[11.5px] font-semibold text-orange-700 hover:underline"
                >
                  <CheckCheck className="h-3.5 w-3.5" aria-hidden />
                  {t.shell.markAllRead}
                </button>
              </form>
            )}
          </div>

          {notifications.length === 0 ? (
            <div className="px-5 py-8 text-center">
              <p className="text-[13px] font-medium text-ink">{t.shell.noNotifications}</p>
              <p className="mt-1 text-[12px] leading-5 text-muted">{t.shell.noNotificationsBody}</p>
            </div>
          ) : (
            <ul className="max-h-80 divide-y divide-line overflow-y-auto scrollbar-thin">
              {notifications.map((item) => (
                <li
                  key={item.id}
                  className={cn("px-4 py-3", !item.readAt && "bg-orange-50/40")}
                >
                  <div className="flex items-start gap-2.5">
                    <span
                      className={cn(
                        "mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full",
                        item.readAt ? "bg-line" : "bg-orange-600",
                      )}
                      aria-hidden
                    />
                    <div className="min-w-0">
                      <p className="text-[12.5px] font-semibold text-ink">{item.title}</p>
                      {item.body ? (
                        <p className="mt-0.5 text-[11.5px] leading-5 text-muted">{item.body}</p>
                      ) : null}
                      <p className="mt-1 text-[10.5px] font-medium text-muted/80">
                        {formatDateTime(item.createdAt, locale)}
                      </p>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <div className="border-t border-line px-4 py-2.5 text-center">
            <Link
              href="/system/notifications"
              onClick={() => setOpen(false)}
              className="text-[11.5px] font-semibold text-navy transition-colors hover:text-orange-700"
            >
              {t.shell.viewAllNotifications}
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
