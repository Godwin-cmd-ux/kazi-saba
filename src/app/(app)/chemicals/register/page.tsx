import type { Metadata } from "next";
import type { Prisma } from "@prisma/client";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { FlashToast } from "@/components/ui/flash-toast";
import {
  ChemicalRegisterView,
  type ChemicalRegisterRow,
} from "@/components/chemicals/register-view";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.chemicals.register.title };
}

const PAGE_SIZE = 15;

export default async function ChemicalRegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; saved?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["chemical.inventory.view"]);
  const printing = params.print === "1";

  const statusParam = params.status === "ACTIVE" || params.status === "INACTIVE" ? params.status : undefined;
  const page = Math.max(1, Number(params.page) || 1);

  const where: Prisma.ChemicalWhereInput =
    statusParam === "ACTIVE" ? { isActive: true } : statusParam === "INACTIVE" ? { isActive: false } : {};

  const [chemicals, total] = await Promise.all([
    prisma.chemical.findMany({
      where,
      include: {
        defaultLocation: { select: { name: true } },
        _count: { select: { batches: true } },
      },
      orderBy: { name: "asc" },
      skip: printing ? 0 : (page - 1) * PAGE_SIZE,
      take: printing ? undefined : PAGE_SIZE,
    }),
    prisma.chemical.count({ where }),
  ]);

  const rows: ChemicalRegisterRow[] = chemicals.map((chemical) => ({
    id: chemical.id,
    seq: chemical.seq,
    code: chemical.code,
    name: chemical.name,
    casNumber: chemical.casNumber,
    hazardClass: chemical.hazardClass,
    baseUnit: chemical.baseUnit,
    reorderLevel: chemical.reorderLevel === null ? null : chemical.reorderLevel.toString(),
    gclaRegistration: chemical.gclaRegistration,
    sdsVersion: chemical.sdsVersion,
    defaultLocationName: chemical.defaultLocation?.name ?? null,
    batchCount: chemical._count.batches,
    isActive: chemical.isActive,
  }));

  return (
    <div className="space-y-5">
      {params.saved === "created" ? <FlashToast>{t.chemicals.register.created}</FlashToast> : null}
      <ChemicalRegisterView
        t={t}
        locale={locale}
        initialChemicals={rows}
        initialTotal={total}
        initialPage={page}
        initialStatus={statusParam ?? ""}
        canCreate={canDo(user, "chemical.chemicals.manage")}
        printMode={printing}
      />
    </div>
  );
}
