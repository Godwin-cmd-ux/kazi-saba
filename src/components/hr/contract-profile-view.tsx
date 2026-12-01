"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Download, FileText, RefreshCw, TriangleAlert } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { FlashToast } from "@/components/ui/flash-toast";
import { ContractForm } from "@/components/hr/contract-form";
import { DocumentUploadForm } from "@/components/hr/document-upload-form";
import type { Dictionary } from "@/i18n";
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
import { desktopBridge } from "@/lib/desktop/bridge";

type Contract = {
  id: string;
  seq: number | null;
  version: number;
  startDate: string | null;
  endDate: string | null;
  status: string;
  notes: string | null;
  employeeId: string;
};
type Employee = {
  id: string;
  fullName: string;
  departmentName: string;
  departmentNameSw: string;
  positionTitle: string | null;
  positionTitleSw: string | null;
};
type HistoryRow = Contract;
type DocumentRow = { id: string; seq: number | null; title: string | null; fileName: string; createdAt: string | null };

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}
function dateString(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (value instanceof Date) return value.toISOString();
  return null;
}
function nullableString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function toContract(row: Record<string, unknown>): Contract {
  return {
    id: asString(row.id),
    seq: typeof row.seq === "number" ? row.seq : null,
    version: Number(row.version ?? 1),
    startDate: dateString(row.startDate),
    endDate: dateString(row.endDate),
    status: asString(row.status) || "ACTIVE",
    notes: nullableString(row.notes),
    employeeId: asString(row.employeeId),
  };
}

export function ContractProfileView({
  t,
  locale,
  initialContract,
  initialEmployee,
  initialHistory,
  initialDocuments,
  savedMessage,
  canRenew,
  canUpload,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialContract: Contract;
  initialEmployee: Employee;
  initialHistory: HistoryRow[];
  initialDocuments: DocumentRow[];
  savedMessage: string | null;
  canRenew: boolean;
  canUpload: boolean;
}) {
  const [contract, setContract] = useState(initialContract);
  const [employee, setEmployee] = useState(initialEmployee);
  const [history, setHistory] = useState(initialHistory);
  const [documents, setDocuments] = useState(initialDocuments);
  const [local, setLocal] = useState(false);
  const [toast, setToast] = useState<string | null>(savedMessage);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  const reload = useCallback(async () => {
    const bridge = desktopBridge();
    if (!bridge) return;
    try {
      const [row, employees, departments, positions, contractRows, documentRows] = await Promise.all([
        bridge.getRecord({ resource: "EmploymentContract", id: initialContract.id }),
        bridge.listRecords({ resource: "Employee", limit: 5000 }),
        bridge.listRecords({ resource: "Department", limit: 500 }),
        bridge.listRecords({ resource: "Position", limit: 500 }),
        bridge.listRecords({ resource: "EmploymentContract", limit: 5000, where: { employeeId: initialContract.employeeId } }),
        bridge.listRecords({ resource: "HrDocument", limit: 500, where: { contractId: initialContract.id } }),
      ]);
      if (!row) return;
      const next = toContract(row);
      const employeeRow = employees.find((entry) => entry.id === next.employeeId);
      const department = departments.find((entry) => entry.id === employeeRow?.departmentId);
      const position = positions.find((entry) => entry.id === employeeRow?.positionId);
      setContract(next);
      setEmployee({
        id: next.employeeId,
        fullName: asString(employeeRow?.fullName) || "—",
        departmentName: asString(department?.name) || "—",
        departmentNameSw: asString(department?.nameSw) || asString(department?.name) || "—",
        positionTitle: nullableString(position?.title),
        positionTitleSw: nullableString(position?.titleSw),
      });
      setHistory(
        contractRows
          .map(toContract)
          .sort((a, b) => b.version - a.version)
          .slice(0, 20),
      );
      setDocuments(
        documentRows.map((document) => ({
          id: asString(document.id),
          seq: typeof document.seq === "number" ? document.seq : null,
          title: nullableString(document.title),
          fileName: asString(document.fileName) || "—",
          createdAt: dateString(document.createdAt),
        })),
      );
      setLocal(true);
    } catch {
      // Keep the server-rendered snapshot if the local profile is closed.
    }
  }, [initialContract.id, initialContract.employeeId]);

  useEffect(() => {
    void reload();
    const timer = window.setInterval(() => void reload(), 10_000);
    return () => window.clearInterval(timer);
  }, [reload]);

  const expiring = isExpiringSoon(contract.endDate ? new Date(contract.endDate) : null);
  const nextStart = contract.endDate
    ? new Date(new Date(contract.endDate).getTime() + 86_400_000)
    : todayUtc();
  const department = locale === "sw" ? employee.departmentNameSw : employee.departmentName;
  const position =
    locale === "sw" && employee.positionTitleSw ? employee.positionTitleSw : employee.positionTitle;

  function Detail({ label, value }: { label: string; value: React.ReactNode }) {
    return (
      <div className="min-w-0">
        <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
        <dd className="mt-0.5 break-words text-[13px] font-medium text-ink">{value || "—"}</dd>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <ReportPageHeader
        eyebrow={t.management.contracts.detailTitle}
        title={contract.seq !== null && contract.startDate ? contractNumber(contract.seq, contract.startDate) : "—"}
        printTitle={`${t.management.contracts.detailTitle} · ${employee.fullName}`}
        printLabel={t.common.print}
        printPeriod={`${contract.seq !== null && contract.startDate ? contractNumber(contract.seq, contract.startDate) : "—"} · ${
          contract.startDate ? formatDay(contract.startDate, localeKey) : "—"
        } – ${contract.endDate ? formatDay(contract.endDate, localeKey) : t.management.contracts.noEnd}`}
        printFilters={[
          `${t.management.contracts.version}: v${contract.version}`,
          `${t.management.fields.status}: ${
            t.management.statuses[contract.status as keyof typeof t.management.statuses] ?? contract.status
          }`,
        ]}
        description={`${employee.fullName} · v${contract.version}`}
        backHref="/management/contracts"
        backLabel={t.management.contracts.back}
        actions={
          <StatusBadge
            status={hrStatusKey(contract.status)}
            label={t.management.statuses[contract.status as keyof typeof t.management.statuses] ?? contract.status}
          />
        }
      />

      {toast ? <FlashToast>{toast}</FlashToast> : null}

      {expiring && contract.status === "ACTIVE" ? (
        <div className="flex items-start gap-3 rounded-xl border border-warning/30 bg-warning/5 px-4 py-3">
          <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden />
          <p className="text-[12.5px] leading-5 text-[#7a540f]">
            {contractExpiryLabel(contract.endDate ? new Date(contract.endDate) : null, {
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
                  href={`/management/employees/${employee.id}`}
                  className="text-navy hover:text-orange-700 hover:underline"
                >
                  {employee.fullName}
                </Link>
              }
            />
            <Detail label={t.management.contracts.version} value={`v${contract.version}`} />
            <Detail
              label={t.management.contracts.start}
              value={contract.startDate ? formatDay(contract.startDate, localeKey) : null}
            />
            <Detail
              label={t.management.contracts.end}
              value={contract.endDate ? formatDay(contract.endDate, localeKey) : t.management.contracts.noEnd}
            />
            <Detail label={t.management.fields.department} value={department} />
            <Detail label={t.management.fields.position} value={position} />
            <Detail label={t.management.fields.notes} value={contract.notes} />
          </dl>
        </section>

        <section className="card">
          <div className="border-b border-line px-5 py-4">
            <h2 className="section-title">{t.management.contracts.documentSection}</h2>
          </div>
          {documents.length === 0 ? (
            <p className="px-5 py-6 text-center text-[12.5px] text-muted">{t.management.contracts.noDocument}</p>
          ) : (
            <ul className="divide-y divide-line px-5">
              {documents.map((document) => (
                <li key={document.id} className="flex items-start justify-between gap-3 py-3">
                  <div className="flex min-w-0 items-start gap-2">
                    <FileText className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden />
                    <div className="min-w-0">
                      <p className="truncate text-[12.5px] font-medium text-ink print:overflow-visible print:whitespace-normal print:break-words print:text-clip">
                        {document.title ?? document.fileName}
                      </p>
                      <p className="text-[10.5px] text-muted">
                        {document.seq !== null ? documentNumber(document.seq) : "—"} ·{" "}
                        {document.createdAt ? formatDay(document.createdAt, localeKey) : "—"}
                      </p>
                    </div>
                  </div>
                  {local ? null : (
                    <a
                      href={`/api/hr/documents/${document.id}`}
                      className="print-hidden inline-flex shrink-0 items-center gap-1 text-[11.5px] font-semibold text-orange-700 hover:underline"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden />
                      {t.common.download}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}
          {!local && canUpload ? (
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
                    {item.seq !== null && item.startDate ? contractNumber(item.seq, item.startDate) : "—"}
                  </Link>
                </Td>
                <Td>v{item.version}</Td>
                <Td className="whitespace-nowrap text-muted">
                  {item.startDate ? formatDay(item.startDate, localeKey) : "—"}
                </Td>
                <Td className="whitespace-nowrap text-muted">
                  {item.endDate ? formatDay(item.endDate, localeKey) : t.management.contracts.noEnd}
                </Td>
                <Td>
                  <StatusBadge
                    status={hrStatusKey(item.status)}
                    label={t.management.statuses[item.status as keyof typeof t.management.statuses] ?? item.status}
                  />
                </Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      </section>

      {contract.status === "ACTIVE" && canRenew ? (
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
              onSaved={() => {
                setToast(t.management.contracts.renewed);
                void reload();
              }}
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
