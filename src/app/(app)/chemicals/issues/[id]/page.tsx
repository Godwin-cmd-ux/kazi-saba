import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ArrowRightLeft, ShieldCheck } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/badge";
import { FormAlert } from "@/components/ui/alert";
import { FlashToast } from "@/components/ui/flash-toast";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { IssueDecision } from "@/components/chemicals/issue-decision";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canBypassMakerChecker, canDo } from "@/lib/hr/access";
import { formatDay, formatDayTime } from "@/lib/hr/format";
import { stockSnapshot } from "@/lib/chemicals/ledger";
import { chemicalStatusKey, formatQty, issueNumber } from "@/lib/chemicals/format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.chemicals.issues.title };
}

function Detail({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-[13px] font-medium text-ink">{value || "—"}</dd>
    </div>
  );
}

export default async function IssueDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; print?: string }>;
}) {
  const [{ t, locale }, user, { id }, query] = await Promise.all([
    getDictionary(),
    requireUser(),
    params,
    searchParams,
  ]);
  assertPageAccess(user, ["chemical.issues.view"]);

  const issue = await prisma.chemicalIssue.findUnique({
    where: { id },
    include: {
      requestedBy: { select: { fullName: true } },
      decidedBy: { select: { fullName: true } },
      lines: {
        include: {
          batch: {
            include: {
              chemical: { select: { code: true, name: true, baseUnit: true } },
              location: { select: { name: true } },
            },
          },
        },
        orderBy: { createdAt: "asc" },
      },
    },
  });
  if (!issue) notFound();

  const batchIds = [...new Set(issue.lines.map((line) => line.batchId))];
  const { balances, reservations } = await stockSnapshot(prisma, batchIds);

  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const savedMessage =
    query.saved === "created"
      ? t.chemicals.issues.created
      : query.saved === "approved"
        ? t.chemicals.issues.approved
        : query.saved === "rejected"
          ? t.chemicals.issues.rejected
          : null;
  const isPending = issue.status === "PENDING";
  const isRequester = issue.requestedById === user.id;
  const canDecide = isPending && (!isRequester || canBypassMakerChecker(user)) && canDo(user, "chemical.issues.approve");

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <ReportPageHeader
        printTitle={`${t.chemicals.issues.number}: ${issueNumber(issue.seq, issue.issueDate)}`}
        printLabel={t.common.print}
        printPeriod={formatDay(issue.issueDate, localeKey)}
        printFilters={[issue.requestedFor, t.chemicals.issues.statuses[issue.status]]}
        eyebrow={t.chemicals.eyebrow}
        title={issue.requestedFor}
        description={`${issueNumber(issue.seq, issue.issueDate)} · ${formatDay(issue.issueDate, localeKey)}`}
        backHref="/chemicals/issues"
        backLabel={t.chemicals.issues.backToList}
      />

      {savedMessage ? <FlashToast>{savedMessage}</FlashToast> : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
              <div>
                <h2 className="section-title">{t.chemicals.issues.number}</h2>
                <p className="mt-0.5 font-mono text-[11.5px] text-muted">
                  {issueNumber(issue.seq, issue.issueDate)}
                </p>
              </div>
              <StatusBadge
                status={chemicalStatusKey(issue.status)}
                label={t.chemicals.issues.statuses[issue.status]}
              />
            </div>
            <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
              <Detail label={t.chemicals.issues.date} value={formatDay(issue.issueDate, localeKey)} />
              <Detail label={t.chemicals.issues.requestedFor} value={issue.requestedFor} />
              <Detail label={t.chemicals.issues.purpose} value={issue.purpose} />
              <Detail label={t.chemicals.receipts.createdBy} value={issue.requestedBy.fullName} />
              <Detail label={t.chemicals.issues.notes} value={issue.notes} />
            </dl>
          </section>

          <section className="card overflow-hidden">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{t.chemicals.issues.linesTitle}</h2>
            </div>
            <Table minWidth="min-w-[760px]">
              <thead>
                <tr>
                  <Th>{t.chemicals.movements.chemical}</Th>
                  <Th>{t.chemicals.movements.batch}</Th>
                  <Th align="right">{t.chemicals.issues.requested}</Th>
                  <Th align="right">{t.chemicals.issues.available}</Th>
                </tr>
              </thead>
              <tbody>
                {issue.lines.map((line) => {
                  const available =
                    (balances.get(line.batchId) ?? 0) - (reservations.get(line.batchId) ?? 0);
                  return (
                    <Tr key={line.id}>
                      <Td>
                        <span className="font-semibold text-navy">{line.batch.chemical.name}</span>
                        <p className="mt-0.5 font-mono text-[10.5px] text-muted">{line.batch.chemical.code}</p>
                      </Td>
                      <Td>
                        <Link
                          href={`/chemicals/batches/${line.batch.id}`}
                          className="font-mono text-[11.5px] text-muted hover:text-orange-700 hover:underline"
                        >
                          {line.batch.batchNumber}
                        </Link>
                        <p className="mt-0.5 text-[11px] text-muted">{line.batch.location.name}</p>
                      </Td>
                      <Td align="right" className="font-semibold text-navy">
                        {formatQty(line.quantity, localeKey)} {t.chemicals.units[line.batch.chemical.baseUnit]}
                      </Td>
                      <Td align="right" className="text-muted">
                        {formatQty(available, localeKey)} {t.chemicals.units[line.batch.chemical.baseUnit]}
                      </Td>
                    </Tr>
                  );
                })}
              </tbody>
            </Table>
          </section>
        </div>

        <aside className="space-y-5">
          <section className={`card ${isPending ? "print-hidden" : ""}`}>
            <div className="border-b border-line px-5 py-4">
              <div className="flex items-center gap-2">
                {isPending ? (
                  <ArrowRightLeft className="h-4 w-4 text-orange-600" aria-hidden />
                ) : (
                  <ShieldCheck className="h-4 w-4 text-success" aria-hidden />
                )}
                <h2 className="section-title">{t.chemicals.issues.approveTitle}</h2>
              </div>
              <p className="mt-1 text-[12px] leading-5 text-muted">{t.chemicals.issues.approveBody}</p>
            </div>
            <div className="space-y-3 p-5">
              {isPending ? (
                isRequester ? (
                  <FormAlert tone="error">{t.chemicals.issues.selfApprove}</FormAlert>
                ) : canDecide ? (
                  <IssueDecision t={t} issueId={issue.id} />
                ) : (
                  <p className="text-[12.5px] text-muted">{t.chemicals.validation.notAllowed}</p>
                )
              ) : (
                <dl className="grid gap-4">
                  <Detail label={t.chemicals.issues.decidedBy} value={issue.decidedBy?.fullName} />
                  <Detail
                    label={t.chemicals.issues.decidedOn}
                    value={issue.decidedAt ? formatDayTime(issue.decidedAt, localeKey) : null}
                  />
                  <Detail label={t.chemicals.issues.decisionNote} value={issue.decisionNote} />
                </dl>
              )}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
