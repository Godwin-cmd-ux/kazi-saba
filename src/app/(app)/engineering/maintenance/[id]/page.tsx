import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ClipboardList, PlayCircle, ShieldCheck, Wrench } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Badge, StatusBadge, type BadgeTone } from "@/components/ui/badge";
import { FlashToast } from "@/components/ui/flash-toast";
import { ClearanceStatusCard } from "@/components/finance/clearance-status";
import {
  CompleteWorkOrderForm,
  StartWorkOrderForm,
  WorkOrderApprovalActions,
} from "@/components/engineering/work-order-actions";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { formatDayTime, formatTzs } from "@/lib/hr/format";
import { engineeringStatusKey, workOrderNumber } from "@/lib/engineering/format";
import { expenseNumber, financeStatusKey } from "@/lib/finance/format";
import { sourceClearance } from "@/lib/finance/clearance";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.engineering.maintenance.title };
}

const priorityTones: Record<string, BadgeTone> = {
  LOW: "neutral",
  MEDIUM: "info",
  HIGH: "warning",
  CRITICAL: "danger",
};

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 whitespace-pre-line break-words text-[13px] font-medium text-ink">{value || "—"}</dd>
    </div>
  );
}

export default async function WorkOrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const [{ t, locale }, user, { id }, query] = await Promise.all([
    getDictionary(),
    requireUser(),
    params,
    searchParams,
  ]);
  assertPageAccess(user, ["engineering.maintenance.view"]);

  const order = await prisma.maintenanceWorkOrder.findUnique({
    where: { id },
    include: {
      machine: { select: { id: true, code: true, name: true, status: true } },
      requestedBy: { select: { fullName: true } },
      approvedBy: { select: { fullName: true } },
    },
  });

  if (!order) notFound();

  const maintenanceExpense = await prisma.expense.findFirst({
    where: { supportingRef: workOrderNumber(order.seq), category: "MAINTENANCE" },
    orderBy: { createdAt: "desc" },
    select: { id: true, seq: true, expenseDate: true, payee: true, amount: true, status: true },
  });
  const clearance = maintenanceExpense
    ? await sourceClearance(prisma, "expense", maintenanceExpense.id)
    : null;

  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const savedMessages: Record<string, string> = {
    created: t.engineering.maintenance.created,
    approved: t.engineering.maintenance.approvedSaved,
    cancelled: t.engineering.maintenance.cancelledSaved,
    started: t.engineering.maintenance.startedSaved,
    completed: t.engineering.maintenance.completedSaved,
  };
  const savedMessage = query.saved ? savedMessages[query.saved] : undefined;

  const canApprove = canDo(user, "engineering.maintenance.approve");
  const canComplete = canDo(user, "engineering.maintenance.complete");
  const canViewExpense = canDo(user, "finance.expenses.view");
  const isOwnRequest = order.requestedById === user.id;

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <ReportPageHeader
        eyebrow={t.engineering.eyebrow}
        title={order.title}
        printTitle={`${t.engineering.maintenance.title} · ${order.title}`}
        printLabel={t.common.print}
        printPeriod={`${workOrderNumber(order.seq)} · ${formatDayTime(order.createdAt, localeKey)}`}
        printFilters={[
          `${t.engineering.maintenance.priority}: ${t.engineering.maintenance.priorities[order.priority]}`,
          `${t.engineering.maintenance.filterStatus}: ${t.engineering.maintenance.statuses[order.status]}`,
        ]}
        description={`${workOrderNumber(order.seq)} · ${order.machine.code} · ${order.machine.name}`}
        backHref="/engineering/maintenance"
        backLabel={t.engineering.maintenance.backToList}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={priorityTones[order.priority] ?? "neutral"} dot>
              {t.engineering.maintenance.priorities[order.priority]}
            </Badge>
            <StatusBadge
              status={engineeringStatusKey(order.status)}
              label={t.engineering.maintenance.statuses[order.status]}
            />
          </div>
        }
      />

      {savedMessage ? <FlashToast>{savedMessage}</FlashToast> : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <section className="card">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{t.engineering.maintenance.number}</h2>
              <p className="mt-0.5 font-mono text-[11.5px] text-muted">{workOrderNumber(order.seq)}</p>
            </div>
            <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
              <Detail
                label={t.engineering.maintenance.machine}
                value={
                  <Link
                    href={`/engineering/machinery/${order.machine.id}`}
                    className="text-navy hover:text-orange-700 hover:underline"
                  >
                    {order.machine.code} · {order.machine.name}
                  </Link>
                }
              />
              <Detail
                label={t.engineering.maintenance.priority}
                value={t.engineering.maintenance.priorities[order.priority]}
              />
              <Detail label={t.engineering.maintenance.requestedBy} value={order.requestedBy.fullName} />
              <Detail label={t.engineering.maintenance.createdLabel} value={formatDayTime(order.createdAt, localeKey)} />
              <Detail label={t.engineering.maintenance.decidedBy} value={order.approvedBy?.fullName} />
              <Detail
                label={t.engineering.maintenance.approvedLabel}
                value={order.approvedAt ? formatDayTime(order.approvedAt, localeKey) : null}
              />
              <Detail
                label={t.engineering.maintenance.startedLabel}
                value={order.startedAt ? formatDayTime(order.startedAt, localeKey) : null}
              />
              <Detail
                label={t.engineering.maintenance.completedLabel}
                value={order.completedAt ? formatDayTime(order.completedAt, localeKey) : null}
              />
              <Detail
                label={t.engineering.maintenance.cost}
                value={order.costTzs !== null ? formatTzs(order.costTzs) : null}
              />
            </dl>
          </section>

          <section className="card">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{t.engineering.maintenance.description}</h2>
            </div>
            <div className="p-5 sm:p-6">
              <p className="whitespace-pre-line text-[13px] leading-6 text-ink">{order.description}</p>
            </div>
          </section>

          {order.status === "COMPLETED" ? (
            <section className="card">
              <div className="border-b border-line px-5 py-4 sm:px-6">
                <h2 className="section-title">{t.engineering.maintenance.resolution}</h2>
              </div>
              <div className="p-5 sm:p-6">
                <p className="whitespace-pre-line text-[13px] leading-6 text-ink">{order.resolution || "—"}</p>
              </div>
            </section>
          ) : null}

          {maintenanceExpense ? (
            <section className="card">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
                <h2 className="section-title">{t.finance.expenses.categories.MAINTENANCE}</h2>
                <StatusBadge
                  status={financeStatusKey(maintenanceExpense.status)}
                  label={t.finance.statuses[maintenanceExpense.status]}
                />
              </div>
              <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
                <Detail
                  label={t.finance.expenses.number}
                  value={canViewExpense ? (
                    <Link
                      href={`/finance/expenses/${maintenanceExpense.id}`}
                      className="font-mono text-navy hover:text-orange-700 hover:underline"
                    >
                      {expenseNumber(maintenanceExpense.seq, maintenanceExpense.expenseDate)}
                    </Link>
                  ) : expenseNumber(maintenanceExpense.seq, maintenanceExpense.expenseDate)}
                />
                <Detail label={t.finance.expenses.payee} value={maintenanceExpense.payee} />
                <Detail label={t.finance.expenses.amount} value={formatTzs(maintenanceExpense.amount)} />
              </dl>
            </section>
          ) : null}
        </div>

        <aside className="print-hidden space-y-5">
          <section className="card">
            <div className="border-b border-line px-5 py-4">
              <div className="flex items-center gap-2">
                {order.status === "COMPLETED" || order.status === "CANCELLED" ? (
                  <ShieldCheck className="h-4 w-4 text-success" aria-hidden />
                ) : order.status === "IN_PROGRESS" ? (
                  <PlayCircle className="h-4 w-4 text-orange-600" aria-hidden />
                ) : (
                  <ClipboardList className="h-4 w-4 text-orange-600" aria-hidden />
                )}
                <h2 className="section-title">
                  {order.status === "REQUESTED"
                    ? t.engineering.maintenance.approveTitle
                    : order.status === "IN_PROGRESS"
                      ? t.engineering.maintenance.completeTitle
                      : t.engineering.maintenance.title}
                </h2>
              </div>
              <p className="mt-1 text-[12px] leading-5 text-muted">
                {order.status === "REQUESTED"
                  ? t.engineering.maintenance.approveBody
                  : order.status === "IN_PROGRESS"
                    ? t.engineering.maintenance.completeBody
                    : t.engineering.maintenance.newBody}
              </p>
            </div>
            <div className="space-y-3 p-5">
              {order.status === "REQUESTED" ? (
                canApprove ? (
                  <>
                    <WorkOrderApprovalActions t={t} orderId={order.id} />
                    {isOwnRequest ? (
                      <p className="text-[11.5px] text-muted">{t.engineering.validation.sameApprover}</p>
                    ) : null}
                  </>
                ) : (
                  <p className="text-[12.5px] text-muted">{t.engineering.validation.notAllowed}</p>
                )
              ) : order.status === "APPROVED" ? (
                canComplete ? (
                  <StartWorkOrderForm t={t} orderId={order.id} />
                ) : (
                  <p className="text-[12.5px] text-muted">{t.engineering.validation.notAllowed}</p>
                )
              ) : order.status === "IN_PROGRESS" ? (
                canComplete ? (
                  <CompleteWorkOrderForm t={t} orderId={order.id} />
                ) : (
                  <p className="text-[12.5px] text-muted">{t.engineering.validation.notAllowed}</p>
                )
              ) : (
                <div className="flex items-center gap-2 text-[12.5px] text-muted">
                  <Wrench className="h-4 w-4" aria-hidden />
                  {t.engineering.maintenance.statuses[order.status]}
                </div>
              )}
            </div>
          </section>
        </aside>
      </div>

      <ClearanceStatusCard
        t={t}
        locale={locale}
        canOpen={canDo(user, "finance.clearance.view")}
        clearance={clearance}
      />
    </div>
  );
}
