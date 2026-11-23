import type { Dictionary } from "@/i18n";

export function Metrics({ t }: { t: Dictionary }) {
  const metrics = [
    { value: "6", label: t.landing.metrics.departments },
    { value: "12", label: t.landing.metrics.roles },
    { value: "EN / SW", label: t.landing.metrics.languages },
    { value: "PostgreSQL", label: t.landing.metrics.ledger },
  ];

  return (
    <section className="border-b border-line bg-white">
      <div className="mx-auto grid max-w-7xl grid-cols-2 divide-x divide-line px-5 sm:px-8 lg:grid-cols-4">
        {metrics.map((metric, index) => (
          <div
            key={metric.label}
            className={`px-4 py-7 sm:px-8 ${index < 2 ? "border-b border-line lg:border-b-0" : ""}`}
          >
            <p className="text-[21px] font-bold tracking-tight text-navy sm:text-[24px]">{metric.value}</p>
            <p className="mt-1 text-[12px] font-medium text-muted">{metric.label}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
