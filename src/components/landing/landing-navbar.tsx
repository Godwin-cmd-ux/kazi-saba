"use client";

import { useState } from "react";
import Link from "next/link";
import { Download, Menu, X } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { buttonClasses } from "@/components/ui/button";
import { LanguageSwitcher } from "@/components/i18n/language-switcher";
import type { Dictionary, Locale } from "@/i18n";

export function LandingNavbar({
  t,
  locale,
  signedIn,
  download,
}: {
  t: Dictionary;
  locale: Locale;
  signedIn: boolean;
  /** Published Windows installer, when one is registered. */
  download: { href: string; version: string } | null;
}) {
  const [open, setOpen] = useState(false);
  const links = [
    { href: "#platform", label: t.landing.nav.platform },
    { href: "#departments", label: t.landing.nav.departments },
    { href: "#capabilities", label: t.landing.nav.capabilities },
    { href: "#compliance", label: t.landing.nav.compliance },
  ];

  return (
    <header className="sticky top-0 z-50 border-b border-line/80 bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex h-[72px] max-w-7xl items-center gap-6 px-5 sm:px-8">
        <Link href="/" className="shrink-0" aria-label={t.common.systemName}>
          <Logo markClassName="h-9 w-9" />
        </Link>

        <nav aria-label={t.nav.mainMenu} className="ml-2 hidden items-center gap-0.5 lg:flex">
          {links.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="rounded-lg px-3 py-2 text-[13.5px] font-medium text-muted transition-colors hover:bg-canvas hover:text-navy"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2.5">
          {download ? (
            <a
              href={download.href}
              className={buttonClasses({ size: "sm", className: "hidden sm:inline-flex" })}
              title={`${t.landing.nav.downloadHint} · v${download.version}`}
            >
              <Download className="h-3.5 w-3.5" aria-hidden />
              {t.landing.nav.download}
            </a>
          ) : null}
          <div className="hidden sm:block">
            <LanguageSwitcher locale={locale} label={t.locale.switchTo} />
          </div>
          <Link
            href={signedIn ? "/dashboard" : "/login"}
            className={buttonClasses({ variant: "ghost", size: "sm", className: "hidden sm:inline-flex" })}
          >
            {signedIn ? t.nav.dashboard : t.landing.nav.signIn}
          </Link>
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            aria-controls="landing-mobile-nav"
            aria-label={open ? t.shell.closeMenu : t.shell.openMenu}
            className="grid h-9 w-9 place-items-center rounded-lg border border-line text-navy transition-colors hover:bg-canvas lg:hidden"
          >
            {open ? <X className="h-[18px] w-[18px]" aria-hidden /> : <Menu className="h-[18px] w-[18px]" aria-hidden />}
          </button>
        </div>
      </div>

      {open ? (
        <div id="landing-mobile-nav" className="animate-fade-in border-t border-line bg-white lg:hidden">
          <nav aria-label={t.nav.mainMenu} className="mx-auto max-w-7xl space-y-1 px-5 py-4 sm:px-8">
            {links.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setOpen(false)}
                className="block rounded-lg px-3 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-canvas"
              >
                {link.label}
              </a>
            ))}
            {download ? (
              <a
                href={download.href}
                onClick={() => setOpen(false)}
                className={buttonClasses({ size: "sm", className: "mt-2 w-full" })}
              >
                <Download className="h-3.5 w-3.5" aria-hidden />
                {t.landing.nav.download}
                <span className="font-medium opacity-70">· v{download.version}</span>
              </a>
            ) : null}
            <div className="flex items-center gap-2.5 border-t border-line pt-4">
              <LanguageSwitcher locale={locale} label={t.locale.switchTo} />
              <Link
                href={signedIn ? "/dashboard" : "/login"}
                className={buttonClasses({ variant: "secondary", size: "sm", className: "ml-auto" })}
              >
                {signedIn ? t.nav.dashboard : t.landing.nav.signIn}
              </Link>
            </div>
          </nav>
        </div>
      ) : null}
    </header>
  );
}
