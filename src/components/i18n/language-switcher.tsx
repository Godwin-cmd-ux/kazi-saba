"use client";

import { setLocaleAction } from "@/app/actions/preferences";
import type { Locale } from "@/i18n";
import { cn } from "@/lib/utils";

export function LanguageSwitcher({
  locale,
  label,
  tone = "light",
}: {
  locale: Locale;
  label: string;
  tone?: "light" | "dark";
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        "inline-flex items-center rounded-lg border p-0.5 text-[11.5px] font-bold",
        tone === "light" ? "border-line bg-canvas/60" : "border-white/15 bg-white/5",
      )}
    >
      {(["en", "sw"] as const).map((value) => (
        <form key={value} action={setLocaleAction}>
          <input type="hidden" name="locale" value={value} />
          <button
            type="submit"
            aria-current={locale === value ? "true" : undefined}
            className={cn(
              "rounded-md px-2 py-1 transition-colors",
              locale === value
                ? "bg-white text-navy shadow-sm"
                : tone === "light"
                  ? "text-muted hover:text-navy"
                  : "text-white/60 hover:text-white",
            )}
          >
            {value.toUpperCase()}
          </button>
        </form>
      ))}
    </div>
  );
}
