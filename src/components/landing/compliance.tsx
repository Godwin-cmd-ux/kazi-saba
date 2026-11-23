import { FlaskConical, Gem, Info, Landmark, Lock, type LucideIcon } from "lucide-react";
import type { Dictionary } from "@/i18n";

export function Compliance({ t }: { t: Dictionary }) {
  const items: { icon: LucideIcon; title: string; body: string }[] = [
    { icon: Landmark, title: t.landing.compliance.payrollTitle, body: t.landing.compliance.payrollBody },
    { icon: Gem, title: t.landing.compliance.miningTitle, body: t.landing.compliance.miningBody },
    { icon: FlaskConical, title: t.landing.compliance.chemicalTitle, body: t.landing.compliance.chemicalBody },
    { icon: Lock, title: t.landing.compliance.privacyTitle, body: t.landing.compliance.privacyBody },
  ];

  return (
    <section id="compliance" className="border-b border-line bg-canvas">
      <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:py-24">
        <div className="grid gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16">
          <div>
            <p className="eyebrow">{t.landing.compliance.eyebrow}</p>
            <h2 className="mt-3 max-w-md text-[28px] font-bold leading-tight tracking-tight text-navy sm:text-[32px]">
              {t.landing.compliance.title}
            </h2>
            <p className="mt-3 max-w-md text-[14.5px] leading-7 text-muted">
              {t.landing.compliance.description}
            </p>
            <p className="mt-8 flex max-w-md items-start gap-2.5 rounded-xl border border-line bg-white px-4 py-3.5 text-[12.5px] leading-5 text-muted shadow-card">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-navy-600" aria-hidden />
              {t.landing.compliance.footnote}
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {items.map((item) => {
              const Icon = item.icon;
              return (
                <article key={item.title} className="rounded-card border border-line bg-white p-5 shadow-card">
                  <span className="grid h-9 w-9 place-items-center rounded-lg bg-orange-50 text-orange-700">
                    <Icon className="h-[18px] w-[18px]" aria-hidden />
                  </span>
                  <h3 className="mt-4 text-[14px] font-semibold text-navy">{item.title}</h3>
                  <p className="mt-1.5 text-[12.5px] leading-6 text-muted">{item.body}</p>
                </article>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
