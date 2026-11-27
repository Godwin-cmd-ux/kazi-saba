"use client";

import { usePathname } from "next/navigation";
import { Menu, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import type { Dictionary, Locale } from "@/i18n";
import type {
  ShellNavigationProps,
  ShellNotification,
  ShellUser,
} from "@/components/shell/types";
import { LanguageSwitcher } from "@/components/i18n/language-switcher";
import { QuickSearch } from "@/components/shell/quick-search";
import { NotificationsMenu } from "@/components/shell/notifications-menu";
import { UserMenu } from "@/components/shell/user-menu";

function pageTitleFor(pathname: string, t: Dictionary): string {
  if (pathname === "/dashboard") return t.nav.dashboard;
  if (pathname.startsWith("/management/employees")) return t.nav.employees;
  if (pathname.startsWith("/management/casual-workers")) return t.nav.casualWorkers;
  if (pathname.startsWith("/management/past-workers")) return t.nav.pastWorkers;
  if (pathname.startsWith("/management/contracts")) return t.nav.contracts;
  if (pathname.startsWith("/management/performance/summary")) return t.nav.performanceSummary;
  if (pathname.startsWith("/management/performance")) return t.nav.dailyPerformance;
  if (pathname.startsWith("/management/leave")) return t.nav.leaveRequests;
  if (pathname === "/management") return t.nav.overview;
  if (pathname.startsWith("/engineering/elution")) return t.nav.elutionPlant;
  if (pathname.startsWith("/engineering/production")) return t.nav.production;
  if (pathname.startsWith("/engineering/safety")) return t.nav.safety;
  if (pathname.startsWith("/engineering/maintenance")) return t.nav.maintenance;
  if (pathname.startsWith("/engineering/machinery")) return t.nav.machinery;
  if (pathname === "/engineering") return t.nav.overview;
  return t.dashboard.title;
}

export function Topbar({
  t,
  locale,
  user,
  permissions,
  roleKeys,
  employeeWorkflows,
  notifications,
  collapsed,
  onToggleCollapsed,
  onOpenMobile,
}: ShellNavigationProps & {
  t: Dictionary;
  locale: Locale;
  user: ShellUser;
  notifications: ShellNotification[];
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onOpenMobile: () => void;
}) {
  const pathname = usePathname();
  const pageTitle = pageTitleFor(pathname, t);

  return (
    <header className="print-hidden sticky top-0 z-20 border-b border-line bg-white/95 backdrop-blur">
      <div className="flex h-[64px] items-center gap-2 px-3 sm:gap-3 sm:px-5">
        <button
          type="button"
          onClick={onToggleCollapsed}
          className="hidden h-9 w-9 place-items-center rounded-lg text-muted transition-colors hover:bg-canvas hover:text-navy lg:grid"
          aria-label={collapsed ? t.shell.expand : t.shell.collapse}
        >
          {collapsed ? <PanelLeftOpen className="h-[18px] w-[18px]" aria-hidden /> : <PanelLeftClose className="h-[18px] w-[18px]" aria-hidden />}
        </button>
        <button
          type="button"
          onClick={onOpenMobile}
          className="grid h-9 w-9 place-items-center rounded-lg text-muted transition-colors hover:bg-canvas hover:text-navy lg:hidden"
          aria-label={t.shell.openMenu}
        >
          <Menu className="h-[18px] w-[18px]" aria-hidden />
        </button>

        <nav aria-label="Breadcrumb" className="min-w-0">
          <ol className="flex items-center gap-1.5 text-[12.5px]">
            <li className="hidden text-muted sm:block">KAZI SABA IMS</li>
            <li className="hidden text-muted/50 sm:block" aria-hidden>
              /
            </li>
            <li className="truncate font-semibold text-ink">{pageTitle}</li>
          </ol>
        </nav>

        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          <QuickSearch
            t={t}
            permissions={permissions}
            roleKeys={roleKeys}
            employeeWorkflows={employeeWorkflows}
          />
          <LanguageSwitcher locale={locale} label={t.shell.language} />
          <NotificationsMenu t={t} notifications={notifications} locale={locale} />
          <span className="mx-1 hidden h-6 w-px bg-line sm:block" aria-hidden />
          <UserMenu t={t} user={user} locale={locale} />
        </div>
      </div>
    </header>
  );
}
