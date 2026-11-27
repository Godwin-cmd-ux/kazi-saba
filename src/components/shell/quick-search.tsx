"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Search } from "lucide-react";
import type { Dictionary } from "@/i18n";
import { buildNav, flattenNav } from "@/components/shell/nav-items";
import type { ShellNavigationProps } from "@/components/shell/types";
import { cn } from "@/lib/utils";

export function QuickSearch({
  t,
  permissions,
  roleKeys,
  employeeWorkflows,
}: ShellNavigationProps & {
  t: Dictionary;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  const entries = useMemo(
    () => flattenNav(buildNav(t, permissions, roleKeys, employeeWorkflows)),
    [t, permissions, roleKeys, employeeWorkflows],
  );
  const results = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    const source = normalized ? entries.filter((entry) => entry.label.toLowerCase().includes(normalized)) : entries;
    return source.slice(0, 7);
  }, [entries, query]);

  useEffect(() => {
    function handleClick(event: MouseEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  return (
    <div ref={containerRef} className="relative hidden w-[280px] lg:block xl:w-[320px]">
      <Search
        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted/70"
        aria-hidden
      />
      <input
        type="search"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(event) => {
          if (event.key === "Escape") setOpen(false);
        }}
        placeholder={t.shell.searchPlaceholder}
        aria-label={t.shell.searchPlaceholder}
        role="combobox"
        aria-expanded={open}
        aria-controls="quick-search-results"
        className="h-9 w-full rounded-lg border border-line bg-canvas/70 pl-9 pr-3 text-[13px] text-ink outline-none transition placeholder:text-muted/60 focus:border-orange-600 focus:bg-white focus:ring-4 focus:ring-orange-600/10"
      />

      {open ? (
        <div id="quick-search-results" className="absolute left-0 right-0 top-[calc(100%+8px)] z-50 animate-fade-in overflow-hidden rounded-xl border border-line bg-white shadow-raised">
          <p className="border-b border-line bg-canvas/50 px-3.5 py-2 text-[10.5px] font-bold uppercase tracking-[0.14em] text-muted">
            {t.shell.searchHint}
          </p>
          {results.length === 0 ? (
            <p className="px-4 py-6 text-center text-[13px] text-muted">{t.shell.searchEmpty}</p>
          ) : (
            <ul className="max-h-72 overflow-y-auto py-1 scrollbar-thin">
              {results.map((entry) => (
                <li key={`${entry.label}-${entry.href ?? "soon"}`}>
                  <button
                    type="button"
                    disabled={!entry.href}
                    onClick={() => {
                      if (!entry.href) return;
                      router.push(entry.href);
                      setOpen(false);
                      setQuery("");
                    }}
                    className={cn(
                      "flex w-full items-center gap-2 px-3.5 py-2 text-left text-[13px]",
                      entry.href ? "text-ink hover:bg-canvas" : "cursor-default text-muted/70",
                    )}
                  >
                    <span className="min-w-0 flex-1 truncate">{entry.label}</span>
                    {entry.href ? (
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden />
                    ) : (
                      <span className="shrink-0 rounded bg-canvas px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-muted/60 ring-1 ring-line">
                        {t.common.soon}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
