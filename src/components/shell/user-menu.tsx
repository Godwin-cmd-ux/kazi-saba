"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, LogOut } from "lucide-react";
import type { Dictionary } from "@/i18n";
import type { ShellUser } from "@/components/shell/types";
import { signOutAction } from "@/app/(app)/actions";

export function UserMenu({ t, user, locale }: { t: Dictionary; user: ShellUser; locale: string }) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const roleLabel = locale === "sw" && user.roles[0] ? user.roles[0].nameSw : user.roles[0]?.name;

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
        aria-label={t.shell.signedInAs + " " + user.fullName}
        className="flex items-center gap-2.5 rounded-lg py-1 pl-1 pr-2 transition-colors hover:bg-canvas"
      >
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-navy text-[11.5px] font-bold text-white">
          {user.initials}
        </span>
        <span className="hidden min-w-0 text-left md:block">
          <span className="block max-w-[140px] truncate text-[12.5px] font-semibold leading-4 text-ink">
            {user.fullName}
          </span>
          <span className="block max-w-[140px] truncate text-[10.5px] leading-4 text-muted">
            {roleLabel ?? t.shell.account}
          </span>
        </span>
        <ChevronDown className="hidden h-3.5 w-3.5 text-muted md:block" aria-hidden />
      </button>

      {open ? (
        <div className="absolute right-0 top-[calc(100%+10px)] z-50 w-[280px] animate-fade-in overflow-hidden rounded-xl border border-line bg-white shadow-raised">
          <div className="border-b border-line px-4 py-4">
            <p className="text-[13.5px] font-semibold text-navy">{user.fullName}</p>
            <p className="mt-0.5 truncate text-[12px] text-muted">{user.email}</p>
            <dl className="mt-3 space-y-1.5 text-[11.5px]">
              {user.department ? (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">{t.shell.department}</dt>
                  <dd className="max-w-[150px] truncate font-medium text-ink">{user.department}</dd>
                </div>
              ) : null}
              <div className="flex justify-between gap-3">
                <dt className="text-muted">{t.shell.role}</dt>
                <dd className="max-w-[150px] truncate text-right font-medium text-ink">
                  {user.roles.map((role) => (locale === "sw" ? role.nameSw : role.name)).join(", ") || "—"}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">{t.shell.permissions}</dt>
                <dd className="font-medium text-ink">{user.permissionCount}</dd>
              </div>
            </dl>
          </div>
          <form action={signOutAction}>
            <button
              type="submit"
              className="flex w-full items-center gap-2.5 px-4 py-3 text-left text-[12.5px] font-semibold text-danger transition-colors hover:bg-danger/5"
            >
              <LogOut className="h-4 w-4" aria-hidden />
              {t.shell.signOut}
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
}
