import type { Metadata } from "next";
import { RegisterView, type RegisterMovementRow } from "@/components/gold/register-view";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";
import { lotNumber, purchaseNumber, saleNumber, transferNumber } from "@/lib/gold/format";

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

  const month = params.month && MONTH_PATTERN.test(params.month) ? params.month : "";
  const typeParam = TYPES.includes(params.type as (typeof TYPES)[number])
    ? (params.type as (typeof TYPES)[number])
    : undefined;

  const first = await prisma.goldMovement.findFirst({
    orderBy: { movedAt: "asc" },
    select: { movedAt: true },
  });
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
      lot: { select: { seq: true } },
      purchase: { select: { seq: true, purchaseDate: true } },
      sale: { select: { seq: true, saleDate: true } },
      transfer: { select: { seq: true, transferDate: true } },
    },
    orderBy: [{ movedAt: "desc" }, { createdAt: "desc" }],
    take: printing ? undefined : 300,
  });

  const viewRows: RegisterMovementRow[] = movements.map((movement) => {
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
    return {
      id: movement.id,
      movedAt: movement.movedAt.toISOString(),
      reference,
      type: movement.type,
      locationName: movement.location.name,
      grossWeight: Number(movement.grossWeight),
      fineWeight: Number(movement.fineWeight),
      purity: Number(movement.purity),
    };
  });

  return (
    <RegisterView
      t={t}
      locale={locale}
      initialRows={viewRows}
      initialMonths={months}
      initialMonth={month}
      initialType={typeParam ?? ""}
      printMode={printing}
    />
  );
}
