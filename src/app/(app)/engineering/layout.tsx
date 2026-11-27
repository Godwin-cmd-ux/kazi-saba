import { requireUser } from "@/lib/auth/session";
import { assertDepartmentAccess } from "@/lib/hr/access";

export default async function EngineeringLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  assertDepartmentAccess(user, "engineering");
  return children;
}
