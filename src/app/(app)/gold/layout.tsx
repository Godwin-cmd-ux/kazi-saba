import { requireUser } from "@/lib/auth/session";
import { assertDepartmentAccess } from "@/lib/hr/access";

export default async function GoldLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  assertDepartmentAccess(user, "gold");
  return children;
}
