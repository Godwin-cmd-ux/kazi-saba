import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { Dictionary } from "@/i18n";
import { buttonClasses } from "@/components/ui/button";

export function CallToAction({ t }: { t: Dictionary }) {
  return (
    <section className="bg-canvas">
      <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:py-24">
        <div className="relative overflow-hidden rounded-2xl bg-navy-950 px-6 py-12 sm:px-10 lg:px-14 lg:py-14">
          <div aria-hidden className="hero-grid absolute inset-0 opacity-60" />
          <div
            aria-hidden
            className="absolute -right-20 -top-24 h-72 w-72 rounded-full bg-orange-600/20 blur-[100px]"
          />
          <div className="relative flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-xl">
              <h2 className="text-[26px] font-bold leading-tight tracking-tight text-white sm:text-[30px]">
                {t.landing.cta.title}
              </h2>
              <p className="mt-3 text-[14px] leading-7 text-white/60">{t.landing.cta.description}</p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Link href="/login" className={buttonClasses({ size: "lg" })}>
                {t.landing.cta.signIn}
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
              <Link
                href="/signup"
                className={buttonClasses({
                  variant: "secondary",
                  size: "lg",
                  className: "border-white/15 bg-white/5 text-white shadow-none hover:border-white/25 hover:bg-white/10",
                })}
              >
                {t.landing.cta.createAccount}
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
