import { getDictionary } from "@/lib/locale";
import { RouteModal } from "@/components/ui/route-modal";
import { MyPerformanceEditPanel } from "@/app/(app)/workflows/performance/[id]/edit/editor";

export default async function ModalEditMyPerformanceReportPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [{ t }, { id }] = await Promise.all([getDictionary(), params]);
  return (
    <RouteModal title={t.management.performance.edit} closeLabel={t.common.cancel}>
      <MyPerformanceEditPanel id={id} embedded />
    </RouteModal>
  );
}
