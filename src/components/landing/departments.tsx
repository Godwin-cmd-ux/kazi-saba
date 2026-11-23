import { FlaskConical, Gem, Landmark, ShoppingCart, Users2, Wrench, type LucideIcon } from "lucide-react";
import type { Dictionary } from "@/i18n";

type DepartmentCard = {
  index: string;
  icon: LucideIcon;
  title: string;
  body: string;
};

export function Departments({ t }: { t: Dictionary }) {
  const cards: DepartmentCard[] = [
    { index: "01", icon: Users2, title: t.landing.departments.managementTitle, body: t.landing.departments.managementBody },
    { index: "02", icon: Wrench, title: t.landing.departments.engineeringTitle, body: t.landing.departments.engineeringBody },
    { index: "03", icon: Landmark, title: t.landing.departments.financeTitle, body: t.landing.departments.financeBody },
    { index: "04", icon: FlaskConical, title: t.landing.departments.chemicalsTitle, body: t.landing.departments.chemicalsBody },
    { index: "05", icon: ShoppingCart, title: t.landing.departments.procurementTitle, body: t.landing.departments.procurementBody },
    { index: "06", icon: Gem, title: t.landing.departments.goldTitle, body: t.landing.departments.goldBody },
  ];

  return (
    <section id="departments" className="border-b border-line bg-canvas">
      <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:py-24">
        <div className="max-w-2xl">
          <p className="eyebrow">{t.landing.departments.eyebrow}</p>
          <h2 className="mt-3 text-[28px] font-bold leading-tight tracking-tight text-navy sm:text-[32px]">
            {t.landing.departments.title}
          </h2>
          <p className="mt-3 text-[14.5px] leading-7 text-muted">{t.landing.departments.description}</p>
        </div>

        <div className="mt-12 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {cards.map((card) => {
            const Icon = card.icon;
            return (
              <article
                key={card.index}
                className="group relative rounded-card border border-line bg-white p-6 shadow-card transition duration-200 hover:-translate-y-0.5 hover:border-navy-200 hover:shadow-raised"
              >
                <div className="flex items-start justify-between">
                  <span className="grid h-11 w-11 place-items-center rounded-xl bg-navy-100/50 text-navy transition-colors duration-200 group-hover:bg-orange-50 group-hover:text-orange-700">
                    <Icon className="h-5 w-5" aria-hidden />
                  </span>
                  <span className="text-[11px] font-bold tracking-[0.14em] text-line group-hover:text-navy-200">
                    {card.index}
                  </span>
                </div>
                <h3 className="mt-5 text-[15.5px] font-semibold text-navy">{card.title}</h3>
                <p className="mt-2 text-[13.5px] leading-6 text-muted">{card.body}</p>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
