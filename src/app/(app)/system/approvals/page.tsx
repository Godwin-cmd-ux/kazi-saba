import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ClipboardCheck } from "lucide-react";
import type { ReactNode } from "react";
import type { Dictionary } from "@/i18n";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { FlashToast } from "@/components/ui/flash-toast";
import { ClearanceDecisionForm } from "@/components/finance/clearance-decision-form";
import { RequisitionDecision } from "@/components/procurement/requisition-decision";
import { LeaveDecisionForm } from "@/components/hr/leave-decision";
import { IssueDecision } from "@/components/chemicals/issue-decision";
import { AdjustmentDecision } from "@/components/chemicals/adjustment-decision";
import { KycDecision } from "@/components/gold/kyc-decision";
import { TransferReceiveForm } from "@/components/gold/transfer-receive-form";
import {
  DesktopNeedsConnection,
  DesktopStaleNotice,
} from "@/components/system/desktop-online";
import { requireUser } from "@/lib/auth/session";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";
import { formatDayTime } from "@/lib/hr/format";
import {
  getApprovalSections,
  totalPending,
  type ApprovalItem,
  type ApprovalSectionKey,
} from "@/lib/system/approvals";

function ApprovalDecision({
  sectionKey,
  item,
  t,
  userId,
}: {
  sectionKey: ApprovalSectionKey;
  item: ApprovalItem;
  t: Dictionary;
  userId: string;
}): ReactNode {
  const a = t.system.approvals;
  if (!item.canAct) {
    return (
      <p className="text-[12px] leading-5 text-muted">
        {item.requestedById === userId ? a.selfDecision : a.notAllowed}
      </p>
    );
  }

  const returnTo = "/system/approvals";
  switch (sectionKey) {
    case "financeClearance":
      return <ClearanceDecisionForm t={t} clearanceId={item.id} returnTo={returnTo} />;
    case "requisitions":
      return <RequisitionDecision t={t} requisitionId={item.id} returnTo={returnTo} />;
    case "leave":
      return <LeaveDecisionForm t={t} requestId={item.id} returnTo={returnTo} />;
    case "chemicalIssues":
      return <IssueDecision t={t} issueId={item.id} returnTo={returnTo} />;
    case "chemicalAdjustments":
      return <AdjustmentDecision t={t} adjustmentId={item.id} returnTo={returnTo} />;
    case "kyc":
      return <KycDecision t={t} kycId={item.id} returnTo={returnTo} />;
    case "goldTransfers":
      return <TransferReceiveForm t={t} transferId={item.id} returnTo={returnTo} />;
  }
}

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.system.approvals.title };
}

export default async function ApprovalsPage({
  searchParams,
}: {
  searchParams: Promise<{ print?: string; saved?: string }>;
}) {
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

      {params.saved === "1" ? <FlashToast>{a.decisionSaved}</FlashToast> : null}
      <DesktopStaleNotice message={t.system.staleNotice} />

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
                  <li key={item.id} className="px-5 py-4">
                    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
                      <Link
                        href={item.href}
                        className="flex min-w-0 flex-col gap-1 transition-colors hover:bg-canvas/60 sm:flex-row sm:items-center sm:justify-between"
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
                      <div className="print-hidden rounded-lg border border-line bg-canvas/40 p-4">
                        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                          {a.decision}
                        </h3>
                        <div className="mt-3">
                          <DesktopNeedsConnection message={a.offlineNote}>
                            <ApprovalDecision
                              sectionKey={section.key}
                              item={item}
                              t={t}
                              userId={user.id}
                            />
                          </DesktopNeedsConnection>
                        </div>
                      </div>
                    </div>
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
