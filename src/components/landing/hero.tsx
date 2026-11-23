import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  FlaskConical,
  Gem,
  Landmark,
  ShieldCheck,
  ShoppingCart,
} from "lucide-react";
import type { Dictionary } from "@/i18n";
import { buttonClasses } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const previewRows = [
  { moduleKey: "finance", icon: Landmark, titleKey: "finance", status: "pending" as const },
  { moduleKey: "gold", icon: Gem, titleKey: "gold", status: "verified" as const },
  { moduleKey: "chemicals", icon: FlaskConical, titleKey: "chemicals", status: "posted" as const },
  { moduleKey: "procurement", icon: ShoppingCart, titleKey: "procurement", status: "approved" as const },
] as const;

export function Hero({ t }: { t: Dictionary }) {
  return (
    <section id="platform" className="relative overflow-hidden bg-navy-950">
      <div aria-hidden className="hero-grid absolute inset-0 opacity-70" />
      <div
        aria-hidden
        className="absolute -right-40 top-[-12rem] h-[34rem] w-[34rem] rounded-full bg-orange-600/15 blur-[130px]"
      />
      <div
        aria-hidden
        className="absolute bottom-[-16rem] left-[-10rem] h-[30rem] w-[30rem] rounded-full bg-[#3A5069]/35 blur-[120px]"
      />

      <div className="relative mx-auto grid max-w-7xl items-center gap-14 px-5 py-16 sm:px-8 lg:grid-cols-[1.04fr_0.96fr] lg:py-24 xl:py-28">
        <div className="animate-fade-up">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3.5 py-1.5 text-[10.5px] font-bold uppercase tracking-[0.18em] text-white/75">
            <span className="h-1.5 w-1.5 rounded-full bg-orange-500" aria-hidden />
            {t.landing.hero.badge}
          </span>

          <h1 className="mt-6 max-w-2xl text-[38px] font-bold leading-[1.08] tracking-tight text-white sm:text-[46px] xl:text-[54px]">
            {t.landing.hero.titleBefore}{" "}
            <span className="text-orange-500">{t.landing.hero.titleAccent}</span>
          </h1>

          <p className="mt-5 max-w-xl text-[15px] leading-7 text-white/65 sm:text-[15.5px]">
            {t.landing.hero.description}
          </p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link
              href="/login"
              className={buttonClasses({ size: "lg", className: "w-full sm:w-auto" })}
            >
              {t.landing.hero.primaryCta}
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
            <a
              href="#departments"
              className={buttonClasses({
                variant: "secondary",
                size: "lg",
                className:
                  "w-full border-white/15 bg-white/5 text-white shadow-none hover:border-white/25 hover:bg-white/10 sm:w-auto",
              })}
            >
              {t.landing.hero.secondaryCta}
              <ArrowUpRight className="h-4 w-4" aria-hidden />
            </a>
          </div>

          <p className="mt-8 flex items-center gap-2 text-[12.5px] font-medium text-white/45">
            <ShieldCheck className="h-4 w-4 text-orange-500/80" aria-hidden />
            {t.landing.hero.trust}
          </p>
        </div>

        <div className="relative hidden animate-fade-up lg:block" style={{ animationDelay: "120ms" }}>
          <div className="absolute -right-6 -top-6 h-24 w-24 rounded-2xl border border-white/10 bg-white/5" aria-hidden />
          <div className="relative mx-auto max-w-[460px] rounded-2xl bg-white/[0.07] p-1.5 shadow-2xl ring-1 ring-white/10 backdrop-blur">
            <div className="overflow-hidden rounded-xl bg-white">
              <div className="flex items-center justify-between border-b border-line px-5 py-4">
                <div className="flex items-center gap-3">
                  <span className="grid h-9 w-9 place-items-center rounded-lg bg-navy-100/70 text-navy">
                    <ShieldCheck className="h-[18px] w-[18px]" aria-hidden />
                  </span>
                  <div>
                    <p className="text-[13.5px] font-semibold text-navy">{t.landing.hero.panelTitle}</p>
                    <p className="text-[11.5px] text-muted">{t.landing.hero.panelSubtitle}</p>
                  </div>
                </div>
                <div className="flex gap-1" aria-hidden>
                  <span className="h-1.5 w-1.5 rounded-full bg-line" />
                  <span className="h-1.5 w-1.5 rounded-full bg-line" />
                  <span className="h-1.5 w-1.5 rounded-full bg-orange-600" />
                </div>
              </div>

              <ul className="divide-y divide-line">
                {previewRows.map((row) => {
                  const Icon = row.icon;
                  const label = t.landing.hero.items[row.titleKey];
                  const moduleLabel = t.nav[row.moduleKey];
                  return (
                    <li key={row.moduleKey} className="flex items-center gap-3 px-5 py-3.5">
                      <span className="grid h-8 w-8 place-items-center rounded-lg bg-canvas text-navy-600">
                        <Icon className="h-4 w-4" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium text-ink">{label}</span>
                        <span className="block text-[11px] uppercase tracking-wider text-muted/80">
                          {moduleLabel}
                        </span>
                      </span>
                      <StatusBadge status={row.status} label={t.landing.status[row.status]} />
                    </li>
                  );
                })}
              </ul>

              <div className="flex items-center gap-2 border-t border-line bg-canvas/60 px-5 py-3 text-[11.5px] font-medium text-muted">
                <ShieldCheck className="h-3.5 w-3.5 text-success" aria-hidden />
                {t.landing.hero.panelFooter}
                <span className="ml-auto rounded-full bg-white px-2 py-0.5 text-[10.5px] font-semibold text-navy ring-1 ring-line">
                  AUDIT
                </span>
              </div>
            </div>
          </div>

          <div
            className={cn(
              "absolute -bottom-5 -left-4 flex items-center gap-2.5 rounded-xl border border-line bg-white px-3.5 py-2.5 shadow-raised",
              "animate-fade-up",
            )}
            style={{ animationDelay: "260ms" }}
          >
            <span className="grid h-7 w-7 place-items-center rounded-md bg-success/10 text-success">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
            </span>
            <span className="text-[11px] font-semibold text-navy">
              RBAC
              <span className="ml-1.5 font-medium text-muted">· 12 roles</span>
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
