import type { Metadata } from "next";
import { getDictionary } from "@/lib/locale";
import { PerformanceEditPanel } from "./editor";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.performance.edit };
}

export default async function EditPerformanceReportPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PerformanceEditPanel id={id} />;
}
