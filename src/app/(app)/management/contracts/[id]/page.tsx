import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { ContractProfileView } from "@/components/hr/contract-profile-view";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.contracts.detailTitle };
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

  const savedMessage =
    query.saved === "created"
      ? t.management.contracts.created
      : query.saved === "renewed"
        ? t.management.contracts.renewed
        : query.saved === "document"
          ? t.management.documents.uploaded
          : null;

  return (
    <ContractProfileView
      t={t}
      locale={locale}
      savedMessage={savedMessage}
      canRenew={canDo(user, "management.contracts.renew")}
      canUpload={canDo(user, "management.contracts.create")}
      initialContract={{
        id: contract.id,
        seq: contract.seq,
        version: contract.version,
        startDate: contract.startDate.toISOString(),
        endDate: contract.endDate?.toISOString() ?? null,
        status: contract.status,
        notes: contract.notes,
        employeeId: contract.employeeId,
      }}
      initialEmployee={{
        id: contract.employee.id,
        fullName: contract.employee.fullName,
        departmentName: contract.employee.department.name,
        departmentNameSw: contract.employee.department.nameSw,
        positionTitle: contract.employee.position?.title ?? null,
        positionTitleSw: contract.employee.position?.titleSw ?? null,
      }}
      initialHistory={history.map((item) => ({
        id: item.id,
        seq: item.seq,
        version: item.version,
        startDate: item.startDate.toISOString(),
        endDate: item.endDate?.toISOString() ?? null,
        status: item.status,
        notes: item.notes,
        employeeId: item.employeeId,
      }))}
      initialDocuments={contract.documents.map((document) => ({
        id: document.id,
        seq: document.seq,
        title: document.title,
        fileName: document.fileName,
        createdAt: document.createdAt.toISOString(),
      }))}
    />
  );
}
