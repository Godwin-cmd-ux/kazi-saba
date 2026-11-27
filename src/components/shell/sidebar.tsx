"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, ChevronsUpDown } from "lucide-react";
import type { Dictionary } from "@/i18n";
import { BrandMark, Logo } from "@/components/brand/logo";
import { buildNav } from "@/components/shell/nav-items";
import type { ShellNavigationProps } from "@/components/shell/types";
import { cn } from "@/lib/utils";

export function Sidebar({
  t,
  permissions,
  roleKeys,
  employeeWorkflows,
  collapsed,
  mobileOpen,
  onNavigate,
}: ShellNavigationProps & {
  t: Dictionary;
  collapsed: boolean;
  mobileOpen: boolean;
  onNavigate: () => void;
}) {
  const pathname = usePathname();
  const groups = buildNav(t, permissions, roleKeys, employeeWorkflows);
  const compact = collapsed && !mobileOpen;
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const toggle = (key: string) =>
    setExpanded((current) => ({ ...current, [key]: !current[key] }));

  return (
    <aside
      aria-label={t.nav.mainMenu}
      className={cn(
        "print-hidden fixed inset-y-0 left-0 z-40 flex flex-col bg-navy-950 text-white shadow-sidebar transition-[width,transform] duration-200",
        compact ? "w-[80px]" : "w-[272px]",
        mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0",
      )}
    >
      <div
        className={cn(
          "flex h-[72px] shrink-0 items-center border-b border-white/10",
          compact ? "justify-center px-3" : "px-5",
        )}
      >
        <Link
          href="/dashboard"
          aria-label={t.nav.dashboard}
          onClick={onNavigate}
          className="block"
        >
          {compact ? (
            <BrandMark className="h-9 w-9" />
          ) : (
            <Logo variant="light" markClassName="h-9 w-9" />
          )}
        </Link>
      </div>

      <nav className="flex-1 overflow-y-auto overflow-x-hidden px-3 py-5 scrollbar-thin">
        {groups.map((group) => (
          <div key={group.key} className="mb-6">
            {!compact && (
              <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-white/35">
                {group.label}
              </p>
            )}
            <ul className="space-y-0.5">
              {group.entries.map((entry) => {
                const Icon = entry.icon;
                const hasChildren = Boolean(entry.children?.length);
                const active = entry.href
                  ? pathname === entry.href || (hasChildren && pathname.startsWith(`${entry.href}/`))
                  : false;
                const isOpen = expanded[entry.key] ?? (entry.href ? pathname.startsWith(entry.href) : false);

                return (
                  <li key={entry.key}>
                    {entry.href ? (
                      <div className="flex items-center gap-1">
                        <Link
                          href={entry.href}
                          onClick={onNavigate}
                          title={compact ? entry.label : undefined}
                          aria-current={active ? "page" : undefined}
                          className={cn(
                            "group relative flex min-w-0 flex-1 items-center gap-3 rounded-lg py-2.5 text-[13.5px] font-medium transition-colors",
                            compact ? "justify-center px-2" : "px-3",
                            active
                              ? "bg-white/[0.07] text-white"
                              : "text-white/60 hover:bg-white/[0.04] hover:text-white",
                          )}
                        >
                          {active && (
                            <span className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-orange-500" />
                          )}
                          <Icon
                            className={cn(
                              "h-[18px] w-[18px] shrink-0",
                              active ? "text-orange-400" : "text-white/45 group-hover:text-white/75",
                            )}
                            aria-hidden
                          />
                          {!compact && <span className="truncate">{entry.label}</span>}
                        </Link>
                        {hasChildren && !compact ? (
                          <button
                            type="button"
                            onClick={() => toggle(entry.key)}
                            aria-expanded={isOpen}
                            aria-label={entry.label}
                            className="mr-1 grid h-7 w-7 shrink-0 place-items-center rounded-md text-white/40 transition-colors hover:bg-white/[0.06] hover:text-white"
                          >
                            <ChevronDown
                              className={cn("h-4 w-4 transition-transform", isOpen && "rotate-180")}
                              aria-hidden
                            />
                          </button>
                        ) : null}
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => hasChildren && toggle(entry.key)}
                        aria-expanded={hasChildren ? isOpen : undefined}
                        title={compact ? entry.label : undefined}
                        className={cn(
                          "group flex w-full items-center gap-3 rounded-lg py-2.5 text-left text-[13.5px] font-medium text-white/60 transition-colors hover:bg-white/[0.04] hover:text-white",
                          compact ? "justify-center px-2" : "px-3",
                        )}
                      >
                        <Icon
                          className="h-[18px] w-[18px] shrink-0 text-white/45 group-hover:text-white/75"
                          aria-hidden
                        />
                        {!compact && (
                          <>
                            <span className="flex-1 truncate">{entry.label}</span>
                            {hasChildren ? (
                              <ChevronDown
                                className={cn(
                                  "h-4 w-4 shrink-0 text-white/35 transition-transform",
                                  isOpen && "rotate-180",
                                )}
                                aria-hidden
                              />
                            ) : (
                              <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wider text-white/45">
                                {t.common.soon}
                              </span>
                            )}
                          </>
                        )}
                      </button>
                    )}

                    {hasChildren && !compact && isOpen && (
                      <ul className="mb-1 ml-[26px] mt-0.5 space-y-0.5 border-l border-white/10 pl-3">
                        {entry.children!.map((child) => (
                          <li key={child.label}>
                            {child.href ? (
                              <Link
                                href={child.href}
                                onClick={onNavigate}
                                aria-current={pathname === child.href ? "page" : undefined}
                                className={cn(
                                  "flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-[12.5px] transition-colors",
                                  pathname === child.href
                                    ? "bg-white/[0.07] font-medium text-orange-300"
                                    : "text-white/55 hover:bg-white/[0.04] hover:text-white",
                                )}
                              >
                                <span className="truncate">{child.label}</span>
                              </Link>
                            ) : (
                              <div
                                aria-disabled="true"
                                title={t.shell.comingSoon}
                                className="flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-[12.5px] text-white/40"
                              >
                                <span className="truncate">{child.label}</span>
                                <span className="shrink-0 rounded bg-white/[0.06] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white/35">
                                  {t.common.soon}
                                </span>
                              </div>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className={cn("shrink-0 border-t border-white/10", compact ? "p-3" : "px-5 py-4")}>
        {!compact ? (
          <div className="flex items-center gap-2 text-[11px] text-white/35">
            <ChevronsUpDown className="h-3.5 w-3.5" aria-hidden />
            <span className="font-semibold tracking-[0.16em]">KAZI SABA IMS</span>
            <span className="ml-auto rounded bg-white/[0.06] px-1.5 py-0.5 text-[9.5px] font-bold tracking-wider text-white/40">
              v1.0
            </span>
          </div>
        ) : (
          <div className="text-center text-[9px] font-bold tracking-[0.16em] text-white/30">IMS</div>
        )}
      </div>
    </aside>
  );
}
