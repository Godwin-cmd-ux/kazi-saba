import type { Dictionary } from "@/i18n";

export function Workflow({ t }: { t: Dictionary }) {
  const steps = [
    { title: t.landing.workflow.draftTitle, body: t.landing.workflow.draftBody },
    { title: t.landing.workflow.submittedTitle, body: t.landing.workflow.submittedBody },
    { title: t.landing.workflow.reviewedTitle, body: t.landing.workflow.reviewedBody },
    { title: t.landing.workflow.approvedTitle, body: t.landing.workflow.approvedBody },
    { title: t.landing.workflow.postedTitle, body: t.landing.workflow.postedBody },
  ];

  return (
    <section id="workflow" className="relative overflow-hidden bg-navy-950">
      <div aria-hidden className="hero-grid absolute inset-0 opacity-50" />
      <div
        aria-hidden
        className="absolute -right-32 top-10 h-80 w-80 rounded-full bg-orange-600/10 blur-[110px]"
      />
      <div className="relative mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:py-24">
        <div className="max-w-2xl">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-orange-500">
            {t.landing.workflow.eyebrow}
          </p>
          <h2 className="mt-3 text-[28px] font-bold leading-tight tracking-tight text-white sm:text-[32px]">
            {t.landing.workflow.title}
          </h2>
          <p className="mt-3 text-[14.5px] leading-7 text-white/60">{t.landing.workflow.description}</p>
        </div>

        <ol className="mt-12 grid gap-4 md:grid-cols-2 lg:grid-cols-5">
          {steps.map((step, index) => (
            <li
              key={step.title}
              className="relative rounded-xl border border-white/10 bg-white/[0.04] p-5 backdrop-blur-sm"
            >
              {index < steps.length - 1 ? (
                <span
                  aria-hidden
                  className="absolute -right-4 top-8 hidden h-px w-4 bg-gradient-to-r from-orange-500/60 to-white/10 lg:block"
                />
              ) : null}
              <span className="grid h-8 w-8 place-items-center rounded-full bg-orange-600 text-[12px] font-bold text-white">
                {index + 1}
              </span>
              <h3 className="mt-4 text-[14px] font-semibold text-white">{step.title}</h3>
              <p className="mt-1.5 text-[12.5px] leading-5 text-white/55">{step.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
