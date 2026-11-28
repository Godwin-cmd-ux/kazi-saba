import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ClipboardList, FlaskConical, Plus } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { FlashToast } from "@/components/ui/flash-toast";
import { MachineStatusForm } from "@/components/engineering/machine-status-form";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { formatDay } from "@/lib/hr/format";
import {
  elutionNumber,
  engineeringStatusKey,
  formatGrams,
  formatQuantity,
  machineNumber,
  machineStatusKey,
  productionNumber,
  safetyNumber,
  workOrderNumber,
} from "@/lib/engineering/format";
import { buttonClasses } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.engineering.machines.title };
}

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-[13px] font-medium text-ink">{value || "—"}</dd>
    </div>
  );
}

export default async function MachineDetailPage({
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
  assertPageAccess(user, ["engineering.machinery.view"]);

  const machine = await prisma.machine.findUnique({
    where: { id },
    include: {
      createdBy: { select: { fullName: true } },
      _count: {
        select: {
          productionReports: true,
          elutionJobs: true,
          safetyInspections: true,
          workOrders: true,
        },
      },
      productionReports: {
        orderBy: [{ reportDate: "desc" }, { createdAt: "desc" }],
        take: 10,
      },
      elutionJobs: {
        orderBy: [{ jobDate: "desc" }, { createdAt: "desc" }],
        take: 10,
      },
      safetyInspections: {
        orderBy: [{ inspectionDate: "desc" }, { createdAt: "desc" }],
        take: 10,
      },
      workOrders: {
        orderBy: [{ createdAt: "desc" }],
        take: 10,
      },
    },
  });

  if (!machine) notFound();

  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const savedMessage =
    query.saved === "created"
      ? t.engineering.machines.created
      : query.saved === "status"
        ? t.engineering.machines.statusSaved
        : null;

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <ReportPageHeader
        eyebrow={t.engineering.eyebrow}
        title={machine.name}
        printTitle={machine.name}
        printLabel={t.common.print}
        printFilters={[
          `${t.engineering.machines.code}: ${machineNumber(machine.seq)}`,
          `${t.engineering.machines.category}: ${t.engineering.machines.categories[machine.category]}`,
          `${t.engineering.machines.status}: ${t.engineering.machines.statuses[machine.status]}`,
        ]}
        description={`${machineNumber(machine.seq)} · ${t.engineering.machines.categories[machine.category]}${
          machine.location ? ` · ${machine.location}` : ""
        }`}
        backHref="/engineering/machinery"
        backLabel={t.engineering.machines.backToList}
        actions={
          <>
            {canDo(user, "engineering.maintenance.create") ? (
              <Link
                href={`/engineering/maintenance/new?machineId=${machine.id}`}
                className={buttonClasses({ variant: "secondary" })}
              >
                <ClipboardList className="h-4 w-4" aria-hidden />
                {t.engineering.raiseMaintenance}
              </Link>
            ) : null}
            {canDo(user, "engineering.elution.create") ? (
              <Link
                href={`/engineering/elution/new?machineId=${machine.id}`}
                className={buttonClasses({ variant: "secondary" })}
              >
                <FlaskConical className="h-4 w-4" aria-hidden />
                {t.engineering.recordElution}
              </Link>
            ) : null}
          </>
        }
      />

      {savedMessage ? <FlashToast>{savedMessage}</FlashToast> : null}

      <div className="grid gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
              <div>
                <h2 className="section-title">{machine.name}</h2>
                <p className="mt-0.5 font-mono text-[11.5px] text-muted">{machineNumber(machine.seq)}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge
                  status={machineStatusKey(machine.status)}
                  label={t.engineering.machines.statuses[machine.status]}
                />
                <Badge tone="neutral">{t.engineering.machines.categories[machine.category]}</Badge>
              </div>
            </div>
            <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6 lg:grid-cols-3">
              <Detail label={t.engineering.machines.code} value={<span className="font-mono">{machineNumber(machine.seq)}</span>} />
              <Detail label={t.engineering.machines.location} value={machine.location} />
              <Detail
                label={t.engineering.machines.commissionedAt}
                value={machine.commissionedAt ? formatDay(machine.commissionedAt, localeKey) : null}
              />
              <Detail label={t.engineering.machines.notes} value={machine.notes} />
            </dl>
          </section>

          <section className="card">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{t.engineering.machines.history}</h2>
              <p className="mt-0.5 text-[12px] leading-5 text-muted">{t.engineering.machines.historyBody}</p>
            </div>

            <div className="border-b border-line px-5 py-3.5 sm:px-6">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[12.5px] font-semibold uppercase tracking-wide text-navy">
                  {t.engineering.machines.productionCount}
                </h3>
                <Badge tone="navy">{machine._count.productionReports}</Badge>
              </div>
            </div>
            {machine.productionReports.length === 0 ? (
              <p className="px-5 py-6 text-center text-[12.5px] text-muted sm:px-6">
                {t.engineering.machines.noProduction}
              </p>
            ) : (
              <Table minWidth="min-w-[620px]">
                <thead>
                  <tr>
                    <Th>{t.engineering.production.number}</Th>
                    <Th>{t.engineering.production.reportDate}</Th>
                    <Th>{t.engineering.production.shift}</Th>
                    <Th align="right">{t.engineering.production.tonsMilled}</Th>
                    <Th align="right">{t.engineering.production.goldProduced}</Th>
                  </tr>
                </thead>
                <tbody>
                  {machine.productionReports.map((report) => (
                    <Tr key={report.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        {productionNumber(report.seq, report.reportDate)}
                      </Td>
                      <Td>{formatDay(report.reportDate, localeKey)}</Td>
                      <Td className="text-muted">{t.engineering.production.shifts[report.shift]}</Td>
                      <Td align="right">{formatQuantity(report.tonsMilled, 2, localeKey)}</Td>
                      <Td align="right" className="font-semibold">
                        {formatGrams(report.goldProduced, localeKey)}
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}

            <div className="border-y border-line px-5 py-3.5 sm:px-6">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[12.5px] font-semibold uppercase tracking-wide text-navy">
                  {t.engineering.machines.elutionCount}
                </h3>
                <Badge tone="navy">{machine._count.elutionJobs}</Badge>
              </div>
            </div>
            {machine.elutionJobs.length === 0 ? (
              <p className="px-5 py-6 text-center text-[12.5px] text-muted sm:px-6">
                {t.engineering.machines.noElution}
              </p>
            ) : (
              <Table minWidth="min-w-[620px]">
                <thead>
                  <tr>
                    <Th>{t.engineering.elution.number}</Th>
                    <Th>{t.engineering.elution.customer}</Th>
                    <Th align="right">{t.engineering.elution.estimated}</Th>
                    <Th align="right">{t.engineering.elution.actual}</Th>
                    <Th>{t.engineering.elution.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {machine.elutionJobs.map((job) => (
                    <Tr key={job.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        <Link
                          href={`/engineering/elution/${job.id}`}
                          className="hover:text-orange-700 hover:underline"
                        >
                          {elutionNumber(job.seq, job.jobDate)}
                        </Link>
                      </Td>
                      <Td>{job.customerName}</Td>
                      <Td align="right">{formatGrams(job.estimatedProduct, localeKey)}</Td>
                      <Td align="right">
                        {job.actualVerifiedOutput ? formatGrams(job.actualVerifiedOutput, localeKey) : "—"}
                      </Td>
                      <Td>
                        <StatusBadge
                          status={engineeringStatusKey(job.status)}
                          label={t.engineering.elution.statuses[job.status]}
                        />
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}

            <div className="border-y border-line px-5 py-3.5 sm:px-6">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[12.5px] font-semibold uppercase tracking-wide text-navy">
                  {t.engineering.machines.safetyCount}
                </h3>
                <Badge tone="navy">{machine._count.safetyInspections}</Badge>
              </div>
            </div>
            {machine.safetyInspections.length === 0 ? (
              <p className="px-5 py-6 text-center text-[12.5px] text-muted sm:px-6">
                {t.engineering.machines.noSafety}
              </p>
            ) : (
              <Table minWidth="min-w-[560px]">
                <thead>
                  <tr>
                    <Th>{t.engineering.safety.number}</Th>
                    <Th>{t.engineering.safety.area}</Th>
                    <Th>{t.engineering.safety.inspectionDate}</Th>
                    <Th>{t.engineering.machines.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {machine.safetyInspections.map((inspection) => (
                    <Tr key={inspection.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        <Link
                          href={`/engineering/safety/${inspection.id}`}
                          className="hover:text-orange-700 hover:underline"
                        >
                          {safetyNumber(inspection.seq, inspection.inspectionDate)}
                        </Link>
                      </Td>
                      <Td>{inspection.area}</Td>
                      <Td className="text-muted">{formatDay(inspection.inspectionDate, localeKey)}</Td>
                      <Td>
                        <StatusBadge
                          status={engineeringStatusKey(inspection.status)}
                          label={t.engineering.safety.statuses[inspection.status]}
                        />
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}

            <div className="border-y border-line px-5 py-3.5 sm:px-6">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[12.5px] font-semibold uppercase tracking-wide text-navy">
                  {t.engineering.machines.workOrderCount}
                </h3>
                <Badge tone="navy">{machine._count.workOrders}</Badge>
              </div>
            </div>
            {machine.workOrders.length === 0 ? (
              <p className="px-5 py-6 text-center text-[12.5px] text-muted sm:px-6">
                {t.engineering.machines.noWorkOrders}
              </p>
            ) : (
              <Table minWidth="min-w-[620px]">
                <thead>
                  <tr>
                    <Th>{t.engineering.maintenance.number}</Th>
                    <Th>{t.engineering.maintenance.titleField}</Th>
                    <Th>{t.engineering.maintenance.priority}</Th>
                    <Th>{t.engineering.maintenance.filterStatus}</Th>
                  </tr>
                </thead>
                <tbody>
                  {machine.workOrders.map((order) => (
                    <Tr key={order.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        <Link
                          href={`/engineering/maintenance/${order.id}`}
                          className="hover:text-orange-700 hover:underline"
                        >
                          {workOrderNumber(order.seq)}
                        </Link>
                      </Td>
                      <Td className="font-medium">{order.title}</Td>
                      <Td className="text-muted">{t.engineering.maintenance.priorities[order.priority]}</Td>
                      <Td>
                        <StatusBadge
                          status={engineeringStatusKey(order.status)}
                          label={t.engineering.maintenance.statuses[order.status]}
                        />
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
          </section>
        </div>

        <aside className="print-hidden space-y-5">
          <section className="card">
            <div className="border-b border-line px-5 py-4">
              <h2 className="section-title">{t.engineering.machines.status}</h2>
              <p className="mt-0.5 text-[12px] leading-5 text-muted">{t.engineering.kpis.operationalHint}</p>
            </div>
            <div className="p-5">
              {canDo(user, "engineering.machinery.create") ? (
                <MachineStatusForm t={t} machineId={machine.id} currentStatus={machine.status} />
              ) : (
                <StatusBadge
                  status={machineStatusKey(machine.status)}
                  label={t.engineering.machines.statuses[machine.status]}
                />
              )}
            </div>
          </section>

          <section className="card card-pad">
            <h2 className="section-title">{t.engineering.recordElution}</h2>
            <p className="mt-1 text-[12px] leading-5 text-muted">{t.engineering.elution.estimatedHint}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {canDo(user, "engineering.elution.create") ? (
                <Link
                  href={`/engineering/elution/new?machineId=${machine.id}`}
                  className={buttonClasses({ variant: "secondary", size: "sm" })}
                >
                  <FlaskConical className="h-3.5 w-3.5" aria-hidden />
                  {t.engineering.elution.new}
                </Link>
              ) : null}
              {canDo(user, "engineering.maintenance.create") ? (
                <Link
                  href={`/engineering/maintenance/new?machineId=${machine.id}`}
                  className={buttonClasses({ variant: "secondary", size: "sm" })}
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden />
                  {t.engineering.maintenance.new}
                </Link>
              ) : null}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
