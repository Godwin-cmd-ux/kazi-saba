import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { LanguageSwitcher } from "@/components/i18n/language-switcher";
import { PoweredByGTech } from "@/components/ui/powered-by-gtech";
import { getDictionary } from "@/lib/locale";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const { t, locale } = await getDictionary();
  const points = [t.auth.panel.point1, t.auth.panel.point2, t.auth.panel.point3];

  return (
    <div className="min-h-screen bg-canvas lg:grid lg:grid-cols-[minmax(400px,46%)_1fr]">
      <aside className="relative hidden overflow-hidden bg-navy-950 lg:flex lg:flex-col lg:px-10 lg:py-10 xl:px-14 xl:py-12">
        <div aria-hidden className="hero-grid absolute inset-0 opacity-70" />
        <div
          aria-hidden
          className="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-orange-600/15 blur-[110px]"
        />
        <div
          aria-hidden
          className="absolute -bottom-32 -left-20 h-80 w-80 rounded-full bg-[#3A5069]/40 blur-[100px]"
        />

        <div className="relative">
          <Logo variant="light" />
        </div>

        <div className="relative my-auto max-w-md py-14">
          <p className="text-[10.5px] font-bold uppercase tracking-[0.22em] text-orange-500">
            {t.common.systemName}
          </p>
          <h2 className="mt-4 text-[32px] font-bold leading-[1.18] tracking-tight text-white xl:text-[36px]">
            {t.auth.panel.headline}
          </h2>
          <p className="mt-4 text-[14.5px] leading-7 text-white/60">{t.auth.panel.body}</p>
          <ul className="mt-9 space-y-4">
            {points.map((point) => (
              <li key={point} className="flex items-start gap-3 text-[13.5px] leading-6 text-white/80">
                <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-orange-600/15 text-orange-500">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
                </span>
                {point}
              </li>
            ))}
          </ul>
        </div>

        <div className="relative flex items-center justify-between border-t border-white/10 pt-5 text-[11.5px] text-white/40">
          <span>{t.auth.panel.footnote}</span>
          <span className="font-semibold tracking-[0.18em] text-white/35">IMS</span>
        </div>
      </aside>

      <main className="flex min-h-screen flex-col">
        <header className="flex items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <Link href="/" aria-label={t.common.backHome} className="lg:hidden">
            <Logo showSubtitle={false} />
          </Link>
          <div className="ml-auto flex items-center gap-3">
            <Link
              href="/"
              className="hidden text-[12.5px] font-medium text-muted transition-colors hover:text-navy sm:block"
            >
              {t.common.backHome}
            </Link>
            <LanguageSwitcher locale={locale} label={t.locale.switchTo} />
          </div>
        </header>

        <div className="flex flex-1 items-start justify-center px-5 py-6 sm:px-8 lg:items-center lg:py-10">
          <div className="w-full max-w-[440px] animate-fade-up rounded-2xl border border-line bg-white p-6 shadow-card sm:p-8">
            {children}
          </div>
        </div>

        <footer className="px-5 pb-6 text-center text-[11.5px] text-muted sm:px-8">
          <p>{t.common.copyright}</p>
          <PoweredByGTech />
        </footer>
      </main>
    </div>
  );
}
