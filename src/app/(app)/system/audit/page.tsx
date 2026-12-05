import type { Metadata } from "next";
import type { Prisma } from "@prisma/client";
import { ScrollText } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Input, Select } from "@/components/ui/field";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClasses } from "@/components/ui/button";
import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";
import { formatDayTime } from "@/lib/hr/format";
import { DesktopStaleNotice } from "@/components/system/desktop-online";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.system.audit.title };
}

const PAGE_SIZE = 20;

export default async function AuditTrailPage({
  searchParams,
}: {
  searchParams: Promise<{ module?: string; q?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["audit.view"]);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const a = t.system.audit;

  const page = Math.max(1, Number(params.page) || 1);
  const print = params.print === "1";
  const q = (params.q ?? "").trim();
  const modules = await prisma.auditLog.findMany({
    distinct: ["module"],
    select: { module: true },
    orderBy: { module: "asc" },
  });
  const moduleParam = modules.some((entry) => entry.module === params.module)
    ? params.module
    : undefined;

  const where: Prisma.AuditLogWhereInput = {
    ...(moduleParam ? { module: moduleParam } : {}),
    ...(q
      ? {
          OR: [
            { action: { contains: q, mode: "insensitive" } },
            { description: { contains: q, mode: "insensitive" } },
            { actorEmail: { contains: q, mode: "insensitive" } },
            { entityId: { contains: q, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [entries, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: print ? 0 : (page - 1) * PAGE_SIZE,
      take: print ? undefined : PAGE_SIZE,
    }),
    prisma.auditLog.count({ where }),
  ]);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const moduleLabel = (module: string) =>
    (a.modules as Record<string, string>)[module] ?? module;

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <ReportPageHeader
        eyebrow={t.system.eyebrow}
        title={a.title}
        printTitle={a.title}
        printLabel={t.common.print}
        printFilters={[
          moduleParam ? `${a.module}: ${moduleLabel(moduleParam)}` : "",
          q ? `${a.search}: ${q}` : "",
        ].filter(Boolean)}
        description={a.body}
        backHref="/dashboard"
        backLabel={t.system.back}
      />

      <DesktopStaleNotice message={t.system.staleNotice} />

      <form method="get" className="print-hidden card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5">
        <Select name="module" defaultValue={moduleParam ?? ""} className="sm:w-56" aria-label={a.module}>
          <option value="">{a.allModules}</option>
          {modules.map((entry) => (
            <option key={entry.module} value={entry.module}>
              {moduleLabel(entry.module)}
            </option>
          ))}
        </Select>
        <Input
          name="q"
          defaultValue={q}
          placeholder={a.searchPlaceholder}
          className="sm:w-72"
          aria-label={a.search}
        />
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/system/audit" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{total}</span> {a.total}
        </p>
      </form>

      <section className="card overflow-hidden">
        {entries.length === 0 ? (
          <EmptyState icon={ScrollText} title={a.empty} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[980px]">
                <thead>
                  <tr>
                    <Th>{a.time}</Th>
                    <Th>{a.actor}</Th>
                    <Th>{a.module}</Th>
                    <Th>{a.action}</Th>
                    <Th>{a.description}</Th>
                    <Th>{a.entity}</Th>
                    <Th>{a.ip}</Th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((entry) => (
                    <Tr key={entry.id}>
                      <Td className="whitespace-nowrap text-muted">
                        {formatDayTime(entry.createdAt, localeKey)}
                      </Td>
                      <Td className="max-w-[180px] truncate print:overflow-visible print:whitespace-normal print:break-words print:text-clip text-muted">{entry.actorEmail}</Td>
                      <Td className="whitespace-nowrap text-muted">{moduleLabel(entry.module)}</Td>
                      <Td className="font-mono text-[11px] text-navy">{entry.action}</Td>
                      <Td className="max-w-[320px] text-ink">{entry.description}</Td>
                      <Td className="max-w-[140px] truncate print:overflow-visible print:whitespace-normal print:break-words print:text-clip font-mono text-[10.5px] text-muted">
                        {entry.entityType ? `${entry.entityType}:${entry.entityId ?? "—"}` : "—"}
                      </Td>
                      <Td className="whitespace-nowrap font-mono text-[10.5px] text-muted">
                        {entry.ipAddress ?? "—"}
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {entries.map((entry) => (
                <li key={entry.id} className="space-y-1 px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-[12px] font-semibold text-navy">{moduleLabel(entry.module)}</p>
                    <p className="shrink-0 text-[10.5px] text-muted">
                      {formatDayTime(entry.createdAt, localeKey)}
                    </p>
                  </div>
                  <p className="font-mono text-[10.5px] text-orange-700">{entry.action}</p>
                  <p className="text-[12px] leading-5 text-ink">{entry.description}</p>
                  <p className="text-[10.5px] text-muted">{entry.actorEmail}</p>
                </li>
              ))}
            </ul>
          </>
        )}

        {!print ? (
          <Pagination
            page={page}
            totalPages={totalPages}
            basePath="/system/audit"
            params={{ module: moduleParam ?? "", q }}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        ) : null}
      </section>
    </div>
  );
}
