import type { Metadata } from "next";
import type { Prisma } from "@prisma/client";
import { RfqsView } from "@/components/procurement/rfqs-view";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.procurement.rfqs.title };
}

const PAGE_SIZE = 12;
const STATUSES = ["OPEN", "AWARDED", "CANCELLED"] as const;

export default async function RfqsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["procurement.rfq.view"]);

  const statusParam = STATUSES.includes(params.status as (typeof STATUSES)[number])
    ? (params.status as (typeof STATUSES)[number])
    : undefined;
  const page = Math.max(1, Number(params.page) || 1);
  const print = params.print === "1";
  const where: Prisma.RfqWhereInput = statusParam ? { status: statusParam } : {};

  const [rfqs, total] = await Promise.all([
    prisma.rfq.findMany({
      where,
      include: {
        requisition: { select: { purpose: true } },
        _count: { select: { quotations: true } },
      },
      orderBy: [{ issuedAt: "desc" }, { createdAt: "desc" }],
      skip: print ? 0 : (page - 1) * PAGE_SIZE,
      take: print ? undefined : PAGE_SIZE,
    }),
    prisma.rfq.count({ where }),
  ]);

  return (
    <RfqsView
      t={t}
      locale={locale}
      initialTotal={total}
      initialPage={page}
      initialStatus={statusParam ?? ""}
      printMode={print}
      initialRows={rfqs.map((rfq) => ({
        id: rfq.id,
        seq: rfq.seq,
        issuedAt: rfq.issuedAt.toISOString(),
        deadline: rfq.deadline ? rfq.deadline.toISOString() : null,
        requisitionPurpose: rfq.requisition.purpose,
        quotationCount: rfq._count.quotations,
        status: rfq.status,
        createdAt: rfq.createdAt.toISOString(),
      }))}
    />
  );
}
