import { getDictionary } from "@/lib/locale";
import { RouteModal } from "@/components/ui/route-modal";
import { EmployeeEditPanel } from "@/app/(app)/management/employees/[id]/edit/editor";

export default async function ModalEditEmployeePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [{ t }, { id }] = await Promise.all([getDictionary(), params]);
  return (
    <RouteModal title={t.management.employees.editTitle} closeLabel={t.common.cancel}>
      <EmployeeEditPanel id={id} embedded />
    </RouteModal>
  );
}
