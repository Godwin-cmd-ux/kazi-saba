import { requireUser } from "@/lib/auth/session";
import { assertDepartmentAccess } from "@/lib/hr/access";

export default async function ChemicalsLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  assertDepartmentAccess(user, "chemicals");
  return children;
}
