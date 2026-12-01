import type { Prisma, PrismaClient } from "@prisma/client";
import { SUPER_ADMIN_ROLE_KEY } from "@/lib/roles";

type Db = PrismaClient | Prisma.TransactionClient;

export type SuperAdminNotice = {
  type: string;
  title: string;
  body?: string;
};

/**
 * Delivers an operational report to every active Super Administrator. Finance
 * actions that change an already-approved record call this so the oversight
 * report lands in the notification bell, not only in the audit log.
 */
export async function notifySuperAdmins(db: Db, notice: SuperAdminNotice): Promise<number> {
  const recipients = await db.user.findMany({
    where: { status: "ACTIVE", roles: { some: { role: { key: SUPER_ADMIN_ROLE_KEY } } } },
    select: { id: true },
  });
  if (recipients.length === 0) return 0;

  await db.notification.createMany({
    data: recipients.map((recipient) => ({
      userId: recipient.id,
      type: notice.type,
      title: notice.title,
      body: notice.body ?? null,
    })),
  });
  return recipients.length;
}
