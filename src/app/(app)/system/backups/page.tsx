import type { Metadata } from "next";
import { DatabaseBackup, Download, Info } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { FormAlert } from "@/components/ui/alert";
import { FlashToast } from "@/components/ui/flash-toast";
import { buttonClasses } from "@/components/ui/button";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { formatDayTime } from "@/lib/hr/format";
import { induceBackupAction } from "@/app/(app)/system/actions";
import { cloudinaryReady } from "@/lib/system/cloudinary";
import {
  DesktopNeedsConnection,
  DesktopStaleNotice,
} from "@/components/system/desktop-online";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.system.backups.title };
}

const backupNumber = (seq: number) => `KS-BKP-${String(seq).padStart(4, "0")}`;

function formatBytes(value: number | null): string {
  if (!value) return "—";
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(2)} MB`;
}

export default async function BackupsPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["system.backups.view"]);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const b = t.system.backups;

  const records = await prisma.backupRecord.findMany({
    orderBy: { startedAt: "desc" },
    include: { triggeredBy: { select: { fullName: true } } },
  });
  const ready = cloudinaryReady();

  const errorMessage =
    params.error === "denied"
      ? b.denied
      : params.error === "busy"
        ? b.busy
        : params.error === "failed"
          ? b.failed
          : null;

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <ReportPageHeader
        eyebrow={t.system.eyebrow}
        title={b.title}
        printTitle={b.title}
        printLabel={t.common.print}
        printPeriod={records[0] ? `${b.started}: ${formatDayTime(records[0].startedAt, localeKey)}` : undefined}
        description={b.body}
        backHref="/dashboard"
        backLabel={t.system.back}
        actions={
          canDo(user, "system.backups.create") ? (
            <DesktopNeedsConnection message={b.offlineNote}>
              <form action={induceBackupAction}>
                <button type="submit" className={buttonClasses()}>
                  <DatabaseBackup className="h-4 w-4" aria-hidden />
                  {b.induce}
                </button>
              </form>
            </DesktopNeedsConnection>
          ) : null
        }
      />

      <DesktopStaleNotice message={t.system.staleNotice} />

      {params.saved ? <FlashToast>{b.saved}</FlashToast> : null}
      {errorMessage ? <FlashToast tone="error">{errorMessage}</FlashToast> : null}

      <section className="print-hidden card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-navy-100/70 text-navy">
          <Info className="h-[18px] w-[18px]" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-[12.5px] font-semibold text-navy">{b.schedule}</p>
          <p className="mt-0.5 text-[11.5px] leading-5 text-muted">{b.automaticHint}</p>
        </div>
        <Badge tone={ready ? "info" : "warning"} className="sm:ml-auto">
          {ready ? b.cloud : b.cloudMissing}
        </Badge>
      </section>

      {!ready ? <div className="print-hidden"><FormAlert tone="error">{b.configHint}</FormAlert></div> : null}

      <section className="card overflow-hidden">
        {records.length === 0 ? (
          <EmptyState icon={DatabaseBackup} title={b.empty} body={b.emptyBody} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[1020px]">
                <thead>
                  <tr>
                    <Th>{b.reference}</Th>
                    <Th>{b.status}</Th>
                    <Th>{b.started}</Th>
                    <Th>{b.completed}</Th>
                    <Th>{b.files}</Th>
                    <Th>{b.storage}</Th>
                    <Th>{b.inducedBy}</Th>
                  </tr>
                </thead>
                <tbody>
                  {records.map((record) => {
                    const schemaHref =
                      record.schemaUrl ??
                      (record.schemaPath
                        ? `/system/backups/${record.id}/download?file=schema`
                        : null);
                    const seedHref =
                      record.seedUrl ??
                      (record.seedPath
                        ? `/system/backups/${record.id}/download?file=seed`
                        : null);
                    return (
                      <Tr key={record.id}>
                        <Td>
                          <span className="font-semibold text-navy">{backupNumber(record.seq)}</span>
                          <div className="mt-1">
                            <Badge tone={record.kind === "INDUCED" ? "orange" : "navy"}>
                              {record.kind === "INDUCED" ? b.induced : b.automatic}
                            </Badge>
                          </div>
                          {record.cloudError ? (
                            <p
                              className="mt-1 max-w-[220px] truncate print:overflow-visible print:whitespace-normal print:break-words print:text-clip text-[10.5px] text-[#9a6a12]"
                              title={record.cloudError}
                            >
                              {record.cloudError}
                            </p>
                          ) : null}
                          {record.error ? (
                            <p
                              className="mt-1 max-w-[220px] truncate print:overflow-visible print:whitespace-normal print:break-words print:text-clip text-[10.5px] text-danger"
                              title={record.error}
                            >
                              {record.error}
                            </p>
                          ) : null}
                        </Td>
                        <Td>
                          <Badge
                            tone={
                              record.status === "COMPLETED"
                                ? "success"
                                : record.status === "RUNNING"
                                  ? "warning"
                                  : "danger"
                            }
                            dot
                          >
                            {b.statuses[record.status]}
                          </Badge>
                        </Td>
                        <Td className="whitespace-nowrap text-muted">
                          {formatDayTime(record.startedAt, localeKey)}
                        </Td>
                        <Td className="whitespace-nowrap text-muted">
                          {record.completedAt ? formatDayTime(record.completedAt, localeKey) : "—"}
                        </Td>
                        <Td>
                          <div className="flex flex-col gap-1">
                            {schemaHref ? (
                              <>
                                <a
                                  href={schemaHref}
                                  target={record.schemaUrl ? "_blank" : undefined}
                                  rel={record.schemaUrl ? "noreferrer" : undefined}
                                  className="print-hidden inline-flex items-center gap-1 text-[11.5px] font-semibold text-orange-700 hover:underline"
                                >
                                  <Download className="h-3 w-3" aria-hidden />
                                  {b.schema} · {formatBytes(record.schemaBytes)}
                                </a>
                                <span className="hidden print:inline">{b.schema} · {formatBytes(record.schemaBytes)}</span>
                              </>
                            ) : (
                              <span className="text-[11.5px] text-muted">{b.schema} · —</span>
                            )}
                            {seedHref ? (
                              <>
                                <a
                                  href={seedHref}
                                  target={record.seedUrl ? "_blank" : undefined}
                                  rel={record.seedUrl ? "noreferrer" : undefined}
                                  className="print-hidden inline-flex items-center gap-1 text-[11.5px] font-semibold text-orange-700 hover:underline"
                                >
                                  <Download className="h-3 w-3" aria-hidden />
                                  {b.seed} · {formatBytes(record.seedBytes)}
                                </a>
                                <span className="hidden print:inline">{b.seed} · {formatBytes(record.seedBytes)}</span>
                              </>
                            ) : (
                              <span className="text-[11.5px] text-muted">{b.seed} · —</span>
                            )}
                          </div>
                        </Td>
                        <Td>
                          <Badge tone={record.storage === "CLOUDINARY" ? "info" : "warning"}>
                            {record.storage === "CLOUDINARY" ? b.cloud : b.local}
                          </Badge>
                        </Td>
                        <Td className="text-muted">
                          {record.triggeredBy?.fullName ?? (record.kind === "AUTOMATIC" ? b.system : "—")}
                        </Td>
                      </Tr>
                    );
                  })}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {records.map((record) => {
                const schemaHref =
                  record.schemaUrl ??
                  (record.schemaPath ? `/system/backups/${record.id}/download?file=schema` : null);
                const seedHref =
                  record.seedUrl ??
                  (record.seedPath ? `/system/backups/${record.id}/download?file=seed` : null);
                return (
                  <li key={record.id} className="space-y-2 px-5 py-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold text-navy">{backupNumber(record.seq)}</p>
                        <p className="mt-0.5 text-[11px] text-muted">
                          {formatDayTime(record.startedAt, localeKey)}
                        </p>
                      </div>
                      <Badge
                        tone={
                          record.status === "COMPLETED"
                            ? "success"
                            : record.status === "RUNNING"
                              ? "warning"
                              : "danger"
                        }
                        dot
                      >
                        {b.statuses[record.status]}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={record.kind === "INDUCED" ? "orange" : "navy"}>
                        {record.kind === "INDUCED" ? b.induced : b.automatic}
                      </Badge>
                      <Badge tone={record.storage === "CLOUDINARY" ? "info" : "warning"}>
                        {record.storage === "CLOUDINARY" ? b.cloud : b.local}
                      </Badge>
                      <span className="text-[11px] text-muted">
                        {record.triggeredBy?.fullName ?? (record.kind === "AUTOMATIC" ? b.system : "—")}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-3">
                      {schemaHref ? (
                        <a
                          href={schemaHref}
                          target={record.schemaUrl ? "_blank" : undefined}
                          rel={record.schemaUrl ? "noreferrer" : undefined}
                          className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-orange-700 hover:underline"
                        >
                          <Download className="h-3 w-3" aria-hidden />
                          {b.schema}
                        </a>
                      ) : null}
                      {seedHref ? (
                        <a
                          href={seedHref}
                          target={record.seedUrl ? "_blank" : undefined}
                          rel={record.seedUrl ? "noreferrer" : undefined}
                          className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-orange-700 hover:underline"
                        >
                          <Download className="h-3 w-3" aria-hidden />
                          {b.seed}
                        </a>
                      ) : null}
                    </div>
                    {record.cloudError ? (
                      <p className="text-[10.5px] leading-4 text-[#9a6a12]">{record.cloudError}</p>
                    ) : null}
                    {record.error ? (
                      <p className="text-[10.5px] leading-4 text-danger">{record.error}</p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
