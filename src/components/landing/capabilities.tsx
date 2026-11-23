import {
  ClipboardCheck,
  FlaskConical,
  Languages,
  ScrollText,
  ShieldCheck,
  SlidersHorizontal,
  type LucideIcon,
} from "lucide-react";
import type { Dictionary } from "@/i18n";

type Capability = { icon: LucideIcon; title: string; body: string };

export function Capabilities({ t }: { t: Dictionary }) {
  const items: Capability[] = [
    { icon: ShieldCheck, title: t.landing.capabilities.accessTitle, body: t.landing.capabilities.accessBody },
    { icon: ClipboardCheck, title: t.landing.capabilities.approvalTitle, body: t.landing.capabilities.approvalBody },
    { icon: ScrollText, title: t.landing.capabilities.auditTitle, body: t.landing.capabilities.auditBody },
    { icon: FlaskConical, title: t.landing.capabilities.ledgerTitle, body: t.landing.capabilities.ledgerBody },
    { icon: SlidersHorizontal, title: t.landing.capabilities.complianceTitle, body: t.landing.capabilities.complianceBody },
    { icon: Languages, title: t.landing.capabilities.bilingualTitle, body: t.landing.capabilities.bilingualBody },
  ];

  return (
    <section id="capabilities" className="border-b border-line bg-white">
      <div className="mx-auto grid max-w-7xl gap-12 px-5 py-20 sm:px-8 lg:grid-cols-[0.85fr_1.15fr] lg:gap-16 lg:py-24">
        <div className="lg:sticky lg:top-28 lg:self-start">
          <p className="eyebrow">{t.landing.capabilities.eyebrow}</p>
          <h2 className="mt-3 max-w-md text-[28px] font-bold leading-tight tracking-tight text-navy sm:text-[32px]">
            {t.landing.capabilities.title}
          </h2>
          <p className="mt-3 max-w-md text-[14.5px] leading-7 text-muted">
            {t.landing.capabilities.description}
          </p>
        </div>

        <div className="grid gap-x-8 gap-y-9 sm:grid-cols-2">
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="flex gap-4">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-line bg-canvas text-navy">
                  <Icon className="h-[18px] w-[18px]" aria-hidden />
                </span>
                <div>
                  <h3 className="text-[14.5px] font-semibold text-navy">{item.title}</h3>
                  <p className="mt-1.5 text-[13px] leading-6 text-muted">{item.body}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
