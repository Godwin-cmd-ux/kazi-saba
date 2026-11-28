import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Download, FileText, RefreshCw, TriangleAlert } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { FlashToast } from "@/components/ui/flash-toast";
import { ContractForm } from "@/components/hr/contract-form";
import { DocumentUploadForm } from "@/components/hr/document-upload-form";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import {
  contractExpiryLabel,
  contractNumber,
  documentNumber,
  formatDay,
  hrStatusKey,
  isExpiringSoon,
  toDateInput,
  todayUtc,
} from "@/lib/hr/format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.contracts.detailTitle };
}

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-[13px] font-medium text-ink">{value || "—"}</dd>
    </div>
  );
}

export default async function ContractDetailPage({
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
  assertPageAccess(user, ["management.contracts.view"]);

  const contract = await prisma.employmentContract.findUnique({
    where: { id },
    include: {
      employee: { include: { department: true, position: true } },
      documents: { orderBy: { createdAt: "desc" } },
    },
  });
  if (!contract) notFound();

  const history = await prisma.employmentContract.findMany({
    where: { employeeId: contract.employeeId },
    orderBy: { version: "desc" },
    take: 20,
  });

  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const expiring = isExpiringSoon(contract.endDate);
  const nextStart = contract.endDate
    ? new Date(contract.endDate.getTime() + 86_400_000)
    : todayUtc();

  const savedMessage =
    query.saved === "created"
      ? t.management.contracts.created
      : query.saved === "renewed"
        ? t.management.contracts.renewed
        : query.saved === "document"
          ? t.management.documents.uploaded
          : null;

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <ReportPageHeader
        eyebrow={t.management.contracts.detailTitle}
        title={contractNumber(contract.seq, contract.startDate)}
        printTitle={`${t.management.contracts.detailTitle} · ${contract.employee.fullName}`}
        printLabel={t.common.print}
        printPeriod={`${contractNumber(contract.seq, contract.startDate)} · ${formatDay(contract.startDate, localeKey)} – ${contract.endDate ? formatDay(contract.endDate, localeKey) : t.management.contracts.noEnd}`}
        printFilters={[
          `${t.management.contracts.version}: v${contract.version}`,
          `${t.management.fields.status}: ${t.management.statuses[contract.status]}`,
        ]}
        description={`${contract.employee.fullName} · v${contract.version}`}
        backHref="/management/contracts"
        backLabel={t.management.contracts.back}
        actions={
          <StatusBadge status={hrStatusKey(contract.status)} label={t.management.statuses[contract.status]} />
        }
      />

      {savedMessage ? <FlashToast>{savedMessage}</FlashToast> : null}

      {expiring && contract.status === "ACTIVE" ? (
        <div className="flex items-start gap-3 rounded-xl border border-warning/30 bg-warning/5 px-4 py-3">
          <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden />
          <p className="text-[12.5px] leading-5 text-[#7a540f]">
            {contractExpiryLabel(contract.endDate, {
              noEnd: t.management.contracts.noEnd,
              daysLeft: t.management.contracts.daysLeft,
            })}
          </p>
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <section className="card lg:col-span-2">
          <div className="border-b border-line px-5 py-4 sm:px-6">
            <h2 className="section-title">{t.management.contracts.termsSection}</h2>
          </div>
          <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
            <Detail
              label={t.management.contracts.employee}
              value={
                <Link
                  href={`/management/employees/${contract.employee.id}`}
                  className="text-navy hover:text-orange-700 hover:underline"
                >
                  {contract.employee.fullName}
                </Link>
              }
            />
            <Detail label={t.management.contracts.version} value={`v${contract.version}`} />
            <Detail label={t.management.contracts.start} value={formatDay(contract.startDate, localeKey)} />
            <Detail
              label={t.management.contracts.end}
              value={contract.endDate ? formatDay(contract.endDate, localeKey) : t.management.contracts.noEnd}
            />
            <Detail
              label={t.management.fields.department}
              value={
                locale === "sw" ? contract.employee.department.nameSw : contract.employee.department.name
              }
            />
            <Detail
              label={t.management.fields.position}
              value={
                contract.employee.position
                  ? locale === "sw" && contract.employee.position.titleSw
                    ? contract.employee.position.titleSw
                    : contract.employee.position.title
                  : null
              }
            />
            <Detail label={t.management.fields.notes} value={contract.notes} />
          </dl>
        </section>

        <section className="card">
          <div className="border-b border-line px-5 py-4">
            <h2 className="section-title">{t.management.contracts.documentSection}</h2>
          </div>
          {contract.documents.length === 0 ? (
            <p className="px-5 py-6 text-center text-[12.5px] text-muted">{t.management.contracts.noDocument}</p>
          ) : (
            <ul className="divide-y divide-line px-5">
              {contract.documents.map((document) => (
                <li key={document.id} className="flex items-start justify-between gap-3 py-3">
                  <div className="flex min-w-0 items-start gap-2">
                    <FileText className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden />
                    <div className="min-w-0">
                      <p className="truncate print:overflow-visible print:whitespace-normal print:break-words print:text-clip text-[12.5px] font-medium text-ink">
                        {document.title ?? document.fileName}
                      </p>
                      <p className="text-[10.5px] text-muted">
                        {documentNumber(document.seq)} · {formatDay(document.createdAt, localeKey)}
                      </p>
                    </div>
                  </div>
                  <a
                    href={`/api/hr/documents/${document.id}`}
                    className="print-hidden inline-flex shrink-0 items-center gap-1 text-[11.5px] font-semibold text-orange-700 hover:underline"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden />
                    {t.common.download}
                  </a>
                </li>
              ))}
            </ul>
          )}
          {canDo(user, "management.contracts.create") ? (
            <div className="print-hidden border-t border-line p-5">
              <DocumentUploadForm t={t} target="contract" id={contract.id} />
            </div>
          ) : null}
        </section>
      </div>

      <section className="card overflow-hidden">
        <div className="border-b border-line px-5 py-4 sm:px-6">
          <h2 className="section-title">{t.management.contracts.employeeContracts}</h2>
        </div>
        <Table minWidth="min-w-[560px]">
          <thead>
            <tr>
              <Th>{t.management.contracts.number}</Th>
              <Th>{t.management.contracts.version}</Th>
              <Th>{t.management.contracts.start}</Th>
              <Th>{t.management.contracts.end}</Th>
              <Th>{t.management.fields.status}</Th>
            </tr>
          </thead>
          <tbody>
            {history.map((item) => (
              <Tr key={item.id} className={item.id === contract.id ? "bg-canvas/60" : undefined}>
                <Td>
                  <Link
                    href={`/management/contracts/${item.id}`}
                    className="font-mono text-[11.5px] font-semibold text-navy hover:text-orange-700 hover:underline"
                  >
                    {contractNumber(item.seq, item.startDate)}
                  </Link>
                </Td>
                <Td>v{item.version}</Td>
                <Td className="whitespace-nowrap text-muted">{formatDay(item.startDate, localeKey)}</Td>
                <Td className="whitespace-nowrap text-muted">
                  {item.endDate ? formatDay(item.endDate, localeKey) : t.management.contracts.noEnd}
                </Td>
                <Td>
                  <StatusBadge status={hrStatusKey(item.status)} label={t.management.statuses[item.status]} />
                </Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      </section>

      {contract.status === "ACTIVE" && canDo(user, "management.contracts.renew") ? (
        <section className="print-hidden card">
          <div className="border-b border-line px-5 py-4 sm:px-6">
            <div className="flex items-center gap-2">
              <RefreshCw className="h-4 w-4 text-orange-600" aria-hidden />
              <h2 className="section-title">{t.management.contracts.renewTitle}</h2>
            </div>
            <p className="mt-1 text-[12px] leading-5 text-muted">{t.management.contracts.renewBody}</p>
          </div>
          <div className="p-5 sm:p-6">
            <ContractForm
              t={t}
              mode="renew"
              contractId={contract.id}
              defaultStart={toDateInput(nextStart)}
              defaultEnd=""
              defaultNotes={contract.notes ?? ""}
              cancelHref={`/management/contracts/${contract.id}`}
            />
          </div>
        </section>
      ) : null}

      <div className="print-hidden flex items-center justify-between">
        <Link href="/management/contracts" className="text-[12.5px] font-semibold text-orange-700 hover:underline">
          {t.management.contracts.back}
        </Link>
        <Badge tone="neutral">{t.management.contracts.employeeContracts}</Badge>
      </div>
    </div>
  );
}
