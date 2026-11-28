import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ClipboardCheck } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { requireUser } from "@/lib/auth/session";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";
import { formatDayTime } from "@/lib/hr/format";
import { getApprovalSections, totalPending } from "@/lib/system/approvals";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.system.approvals.title };
}

export default async function ApprovalsPage({ searchParams }: { searchParams: Promise<{ print?: string }> }) {
  const [{ t, locale }, user, params] = await Promise.all([getDictionary(), requireUser(), searchParams]);
  const print = params.print === "1";
  assertPageAccess(user, ["approvals.view"]);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const a = t.system.approvals;

  const sections = (await getApprovalSections(user, localeKey, print ? null : undefined)).filter(
    (section) => section.count > 0,
  );
  const pending = totalPending(sections);

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <ReportPageHeader
        eyebrow={t.system.eyebrow}
        title={a.title}
        printTitle={a.title}
        printLabel={t.common.print}
        printFilters={[`${a.total}: ${pending}`]}
        description={a.body}
        backHref="/dashboard"
        backLabel={t.system.back}
        actions={
          <Badge tone="warning" dot>
            {pending} {a.total}
          </Badge>
        }
      />

      {sections.length === 0 ? (
        <section className="card">
          <EmptyState icon={ClipboardCheck} title={a.empty} />
        </section>
      ) : (
        <div className="space-y-4">
          {sections.map((section) => (
            <section key={section.key} className="card overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3.5">
                <div className="flex items-center gap-2">
                  <h2 className="text-[13.5px] font-semibold text-navy">{a.sections[section.key]}</h2>
                  <Badge tone="orange">{section.count}</Badge>
                </div>
                <Link
                  href={section.href}
                  className="print-hidden inline-flex items-center gap-1 text-[12px] font-semibold text-orange-700 hover:underline"
                >
                  {a.open}
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                </Link>
              </div>
              <ul className="divide-y divide-line">
                {section.items.map((item) => (
                  <li key={item.id}>
                    <Link
                      href={item.href}
                      className="flex flex-col gap-1 px-5 py-3 transition-colors hover:bg-canvas/60 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <p className="font-mono text-[11.5px] font-semibold text-navy">
                          {item.reference}
                        </p>
                        <p className="mt-0.5 truncate print:overflow-visible print:whitespace-normal print:break-words print:text-clip text-[12.5px] text-ink">{item.detail}</p>
                      </div>
                      <div className="shrink-0 text-[11px] text-muted sm:text-right">
                        <p>
                          {a.requestedBy}: {item.requestedBy}
                        </p>
                        <p className="mt-0.5">
                          {a.since} {formatDayTime(item.since, localeKey)}
                        </p>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
