import type { Metadata } from "next";
import { ClipboardList } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Select } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";
import { formatDay } from "@/lib/hr/format";
import { formatGrams, formatPurity, lotNumber, purchaseNumber, saleNumber, transferNumber } from "@/lib/gold/format";
import { buttonClasses } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.gold.register.title };
}

const TYPES = ["RECEIPT", "SALE", "TRANSFER_OUT", "TRANSFER_IN"] as const;
const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

function monthKey(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; type?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["gold.register.view"]);
  const printing = params.print === "1";

  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const r = t.gold.register;
  const month = params.month && MONTH_PATTERN.test(params.month) ? params.month : "";
  const typeParam = TYPES.includes(params.type as (typeof TYPES)[number])
    ? (params.type as (typeof TYPES)[number])
    : undefined;

  const first = await prisma.goldMovement.findFirst({ orderBy: { movedAt: "asc" }, select: { movedAt: true } });
  const today = new Date();
  const months: string[] = [];
  if (first) {
    const cursor = new Date(Date.UTC(first.movedAt.getUTCFullYear(), first.movedAt.getUTCMonth(), 1));
    const limit = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
    while (cursor <= limit) {
      months.push(monthKey(cursor));
      cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    }
  }

  const range = month
    ? {
        gte: new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1)),
        lt: new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 1)),
      }
    : undefined;

  const movements = await prisma.goldMovement.findMany({
    where: {
      ...(range ? { movedAt: range } : {}),
      ...(typeParam ? { type: typeParam } : {}),
    },
    include: {
      location: { select: { name: true } },
      createdBy: { select: { fullName: true } },
      lot: { select: { seq: true } },
      purchase: { select: { seq: true, purchaseDate: true } },
      sale: { select: { seq: true, saleDate: true } },
      transfer: { select: { seq: true, transferDate: true } },
    },
    orderBy: [{ movedAt: "desc" }, { createdAt: "desc" }],
    take: printing ? undefined : 300,
  });

  let fineIn = 0;
  let fineOut = 0;
  for (const movement of movements) {
    const fine = Number(movement.fineWeight);
    if (movement.type === "RECEIPT" || movement.type === "TRANSFER_IN") fineIn += fine;
    else fineOut += fine;
  }
  const net = fineIn - fineOut;

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPageHeader
        printTitle={r.title}
        printLabel={t.common.print}
        printPeriod={month || undefined}
        printFilters={typeParam ? [`${r.type}: ${r.types[typeParam]}`] : []}
        eyebrow={t.gold.eyebrow}
        title={r.title}
        description={r.body}
        backHref="/gold"
        backLabel={t.gold.back}
      />

      <form method="get" className="card print-hidden flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5">
        <Select name="month" defaultValue={month} className="sm:w-44" aria-label={r.month}>
          <option value="">{r.allMonths}</option>
          {months.map((key) => (
            <option key={key} value={key}>
              {key}
            </option>
          ))}
        </Select>
        <Select name="type" defaultValue={typeParam ?? ""} className="sm:w-52" aria-label={r.type}>
          <option value="">{r.allTypes}</option>
          {TYPES.map((type) => (
            <option key={type} value={type}>
              {r.types[type]}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <a href="/gold/register" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </a>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{movements.length}</span> {r.entries}
        </p>
      </form>

      <div className="grid gap-4 sm:grid-cols-3">
        <section className="card p-4 sm:p-5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted">{r.fineIn}</p>
          <p className="mt-1 text-[20px] font-bold tabular-nums text-success">
            +{formatGrams(fineIn, localeKey)} g
          </p>
        </section>
        <section className="card p-4 sm:p-5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted">{r.fineOut}</p>
          <p className="mt-1 text-[20px] font-bold tabular-nums text-danger">
            −{formatGrams(fineOut, localeKey)} g
          </p>
        </section>
        <section className="card p-4 sm:p-5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted">{r.balance}</p>
          <p className={`mt-1 text-[20px] font-bold tabular-nums ${net >= 0 ? "text-navy" : "text-danger"}`}>
            {net >= 0 ? "+" : "−"}
            {formatGrams(Math.abs(net), localeKey)} g
          </p>
          <p className="mt-2 text-[11px] leading-4 text-muted">{r.monthlySummaryBody}</p>
        </section>
      </div>

      <section className="card overflow-hidden">
        {movements.length === 0 ? (
          <EmptyState icon={ClipboardList} title={r.noResults} />
        ) : (
          <div className="overflow-x-auto">
            <Table minWidth="min-w-[1060px]">
              <thead>
                <tr>
                  <Th>{r.when}</Th>
                  <Th>{r.reference}</Th>
                  <Th>{r.kind}</Th>
                  <Th>{r.direction}</Th>
                  <Th align="right">{r.gross}</Th>
                  <Th align="right">{r.fine}</Th>
                  <Th align="right">{r.purity}</Th>
                  <Th>{r.details}</Th>
                </tr>
              </thead>
              <tbody>
                {movements.map((movement) => {
                  const inbound = movement.type === "RECEIPT" || movement.type === "TRANSFER_IN";
                  const reference =
                    movement.type === "RECEIPT" && movement.purchase
                      ? purchaseNumber(movement.purchase.seq, movement.purchase.purchaseDate)
                      : movement.type === "SALE" && movement.sale
                        ? saleNumber(movement.sale.seq, movement.sale.saleDate)
                        : movement.transfer
                          ? transferNumber(movement.transfer.seq, movement.transfer.transferDate)
                          : movement.lot
                            ? lotNumber(movement.lot.seq)
                            : "—";
                  return (
                    <Tr key={movement.id}>
                      <Td className="whitespace-nowrap text-muted">{formatDay(movement.movedAt, localeKey)}</Td>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">{reference}</Td>
                      <Td className="whitespace-nowrap text-ink">{r.types[movement.type]}</Td>
                      <Td>
                        <Badge tone={inbound ? "success" : "danger"}>
                          {inbound ? r.directions.IN : r.directions.OUT}
                        </Badge>
                      </Td>
                      <Td align="right" className="text-muted">
                        {formatGrams(movement.grossWeight, localeKey)} g
                      </Td>
                      <Td
                        align="right"
                        className={`font-semibold ${inbound ? "text-success" : "text-danger"}`}
                      >
                        {inbound ? "+" : "−"}
                        {formatGrams(movement.fineWeight, localeKey)} g
                      </Td>
                      <Td align="right" className="text-muted">
                        {formatPurity(movement.purity, localeKey)}
                      </Td>
                      <Td className="text-muted">
                        <span className="font-medium text-ink">{movement.location.name}</span>
                        {movement.createdBy ? (
                          <p className="mt-0.5 text-[11px]">{movement.createdBy.fullName}</p>
                        ) : null}
                      </Td>
                    </Tr>
                  );
                })}
              </tbody>
            </Table>
          </div>
        )}
      </section>
    </div>
  );
}
