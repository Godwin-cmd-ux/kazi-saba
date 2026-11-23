import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { LanguageSwitcher } from "@/components/i18n/language-switcher";
import { PoweredByGTech } from "@/components/ui/powered-by-gtech";
import type { Dictionary, Locale } from "@/i18n";

export function LandingFooter({ t, locale }: { t: Dictionary; locale: Locale }) {
  return (
    <footer className="bg-white">
      <div className="mx-auto max-w-7xl px-5 py-14 sm:px-8">
        <div className="grid gap-10 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            <Logo />
            <p className="mt-5 max-w-xs text-[12.5px] leading-6 text-muted">{t.landing.footer.tagline}</p>
            <p className="mt-4 flex items-center gap-2 text-[11.5px] font-medium text-muted">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-success" aria-hidden />
              {t.common.tanzania}
            </p>
          </div>

          <nav aria-label={t.landing.footer.platform}>
            <h3 className="text-[11px] font-bold uppercase tracking-[0.14em] text-navy">
              {t.landing.footer.platform}
            </h3>
            <ul className="mt-4 space-y-2.5 text-[13px] text-muted">
              <li><a href="#platform" className="transition-colors hover:text-navy">{t.landing.nav.platform}</a></li>
              <li><a href="#capabilities" className="transition-colors hover:text-navy">{t.landing.nav.capabilities}</a></li>
              <li><a href="#compliance" className="transition-colors hover:text-navy">{t.landing.nav.compliance}</a></li>
            </ul>
          </nav>

          <nav aria-label={t.landing.footer.departments}>
            <h3 className="text-[11px] font-bold uppercase tracking-[0.14em] text-navy">
              {t.landing.footer.departments}
            </h3>
            <ul className="mt-4 space-y-2.5 text-[13px] text-muted">
              <li><a href="#departments" className="transition-colors hover:text-navy">{t.nav.management}</a></li>
              <li><a href="#departments" className="transition-colors hover:text-navy">{t.nav.engineering}</a></li>
              <li><a href="#departments" className="transition-colors hover:text-navy">{t.nav.finance}</a></li>
              <li><a href="#departments" className="transition-colors hover:text-navy">{t.nav.gold}</a></li>
            </ul>
          </nav>

          <div>
            <h3 className="text-[11px] font-bold uppercase tracking-[0.14em] text-navy">
              {t.landing.footer.account}
            </h3>
            <ul className="mt-4 space-y-2.5 text-[13px] text-muted">
              <li><Link href="/login" className="transition-colors hover:text-navy">{t.landing.footer.signIn}</Link></li>
              <li><Link href="/signup" className="transition-colors hover:text-navy">{t.landing.footer.signUp}</Link></li>
            </ul>
            <div className="mt-5">
              <LanguageSwitcher locale={locale} label={t.locale.switchTo} />
            </div>
          </div>
        </div>

        <div className="mt-12 flex flex-col gap-3 border-t border-line pt-6 text-[11.5px] text-muted sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p>{t.common.copyright}</p>
            <PoweredByGTech />
          </div>
          <p className="rounded-full bg-canvas px-3 py-1 font-medium text-muted ring-1 ring-line">
            {t.common.internalOnly}
          </p>
        </div>
      </div>
    </footer>
  );
}
