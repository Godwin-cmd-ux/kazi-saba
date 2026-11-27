"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import type { Dictionary, Locale } from "@/i18n";
import type {
  ShellNavigationProps,
  ShellNotification,
  ShellUser,
} from "@/components/shell/types";
import { Sidebar } from "@/components/shell/sidebar";
import { Topbar } from "@/components/shell/topbar";
import { PoweredByGTech } from "@/components/ui/powered-by-gtech";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "ks.sidebar.collapsed";

export function AppShell({
  t,
  locale,
  user,
  permissions,
  roleKeys,
  employeeWorkflows,
  notifications,
  children,
}: ShellNavigationProps & {
  t: Dictionary;
  locale: Locale;
  user: ShellUser;
  notifications: ShellNotification[];
  children: React.ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    setCollapsed(window.localStorage.getItem(STORAGE_KEY) === "1");
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  function toggleCollapsed() {
    setCollapsed((value) => {
      const next = !value;
      window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
      return next;
    });
  }

  return (
    <div className="app-shell min-h-screen bg-canvas">
      <Sidebar
        t={t}
        permissions={permissions}
        roleKeys={roleKeys}
        employeeWorkflows={employeeWorkflows}
        collapsed={collapsed}
        mobileOpen={mobileOpen}
        onNavigate={() => setMobileOpen(false)}
      />

      {mobileOpen ? (
        <button
          type="button"
          aria-label={t.shell.closeMenu}
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-30 bg-navy-950/50 backdrop-blur-sm lg:hidden"
        />
      ) : null}

      <div
        className={cn(
          "flex min-h-screen flex-col transition-[padding] duration-200",
          collapsed ? "lg:pl-[80px]" : "lg:pl-[272px]",
        )}
      >
        <Topbar
          t={t}
          locale={locale}
          user={user}
          permissions={permissions}
          roleKeys={roleKeys}
          employeeWorkflows={employeeWorkflows}
          notifications={notifications}
          collapsed={collapsed}
          onToggleCollapsed={toggleCollapsed}
          onOpenMobile={() => setMobileOpen(true)}
        />
        <main className="app-main flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
        <footer className="print-hidden px-4 pb-5 text-[11px] text-muted sm:px-6 lg:px-8">
          <p>{t.common.copyright}</p>
          <PoweredByGTech />
        </footer>
      </div>
    </div>
  );
}
