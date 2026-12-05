import { getDictionary } from "@/lib/locale";
import { RouteModal } from "@/components/ui/route-modal";
import { PerformanceEditPanel } from "@/app/(app)/management/performance/[id]/edit/editor";

export default async function ModalEditPerformanceReportPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [{ t }, { id }] = await Promise.all([getDictionary(), params]);
  return (
    <RouteModal title={t.management.performance.edit} closeLabel={t.common.cancel}>
      <PerformanceEditPanel id={id} embedded />
    </RouteModal>
  );
}
