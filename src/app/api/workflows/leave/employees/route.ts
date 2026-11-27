import { getSessionUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { authorizedEmployeeDepartmentCodes } from "@/lib/hr/access";
import { hasPermission } from "@/lib/rbac";

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user || !hasPermission(user, "workflows.leave.represent")) {
    return Response.json({ error: "Not found" }, { status: 404 });
  }
  const departmentCodes = authorizedEmployeeDepartmentCodes(user);
  if (departmentCodes.length === 0) {
    return Response.json({ error: "Not found" }, { status: 404 });
  }

  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") ?? "").trim().slice(0, 80);
  const employeeId = (searchParams.get("employeeId") ?? "").trim();
  const seqMatch = /^ks[- ]?emp[- ]?0*(\d+)$/i.exec(q)?.[1] ?? (/^0*\d+$/.test(q) ? q.replace(/^0+/, "") : null);
  const where = {
    status: "ACTIVE" as const,
    department: { code: { in: departmentCodes } },
    ...(employeeId ? { id: employeeId } : {}),
    ...(q && !employeeId ? {
      OR: [
        { fullName: { contains: q, mode: "insensitive" as const } },
        { phone: { contains: q } },
        { email: { contains: q, mode: "insensitive" as const } },
        ...(seqMatch ? [{ seq: Number(seqMatch) }] : []),
      ],
    } : {}),
  };

  const employees = await prisma.employee.findMany({
    where,
    orderBy: { fullName: "asc" },
    take: employeeId ? 1 : 20,
    select: {
      id: true,
      seq: true,
      fullName: true,
      phone: true,
      email: true,
      department: { select: { code: true, name: true, nameSw: true } },
    },
  });

  return Response.json(
    { employees },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
