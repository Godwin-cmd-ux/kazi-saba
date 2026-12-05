import type { Metadata } from "next";
import { getDictionary } from "@/lib/locale";
import { EmployeeEditPanel } from "./editor";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.employees.editTitle };
}

export default async function EditEmployeePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <EmployeeEditPanel id={id} />;
}
