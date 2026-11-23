"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { recordAudit } from "@/lib/audit";
import { getSessionUser, requireUser, revokeCurrentSession } from "@/lib/auth/session";
import { prisma } from "@/lib/db";

export async function signOutAction(): Promise<void> {
  const user = await getSessionUser();
  if (user) {
    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: "auth.logout",
      module: "auth",
      description: "Signed out",
    });
  }
  await revokeCurrentSession();
  redirect("/login");
}

export async function markAllNotificationsReadAction(): Promise<void> {
  const user = await requireUser();
  await prisma.notification.updateMany({
    where: { userId: user.id, readAt: null },
    data: { readAt: new Date() },
  });
  revalidatePath("/dashboard");
  revalidatePath("/system/notifications");
}
