import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { ContractForm } from "@/components/hr/contract-form";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";
import { employeeNumber, toDateInput, todayUtc } from "@/lib/hr/format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.contracts.new };
}

export default async function NewContractPage({
  searchParams,
}: {
  searchParams: Promise<{ employeeId?: string }>;
}) {
  const [{ t }, user, params] = await Promise.all([getDictionary(), requireUser(), searchParams]);
  assertPageAccess(user, ["management.contracts.create"]);

  const employees = await prisma.employee.findMany({
    where: { status: "ACTIVE" },
    orderBy: { fullName: "asc" },
    select: { id: true, seq: true, fullName: true, department: { select: { code: true } } },
  });

  const defaultEmployeeId = employees.some((employee) => employee.id === params.employeeId)
    ? params.employeeId
    : undefined;

  return (
    <div className="mx-auto max-w-[900px] space-y-5">
      <PageHeader
        eyebrow={t.management.eyebrow}
        title={t.management.contracts.new}
        description={t.management.contracts.body}
        backHref="/management/contracts"
        backLabel={t.management.contracts.back}
      />
      <ContractForm
        t={t}
        mode="create"
        employees={employees.map((employee) => ({
          id: employee.id,
          label: `${employee.fullName} · ${employeeNumber(employee.seq)} · ${employee.department.code}`,
        }))}
        defaultStart={toDateInput(todayUtc())}
        defaultEnd=""
        defaultEmployeeId={defaultEmployeeId}
        cancelHref="/management/contracts"
      />
    </div>
  );
}
