"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { clientInfoFromHeaders, requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { hasPermission } from "@/lib/rbac";
import { runBackup } from "@/lib/system/backup";

export async function induceBackupAction(): Promise<void> {
  const user = await requireUser();
  if (!hasPermission(user, "system.backups.create")) {
    redirect("/system/backups?error=denied");
  }

  const running = await prisma.backupRecord.count({ where: { status: "RUNNING" } });
  if (running > 0) {
    redirect("/system/backups?error=busy");
  }

  const ipAddress = clientInfoFromHeaders(await headers()).ipAddress;
  try {
    await runBackup({
      kind: "INDUCED",
      triggeredById: user.id,
      actorEmail: user.email,
      ipAddress,
    });
  } catch {
    redirect("/system/backups?error=failed");
  }

  revalidatePath("/system/backups");
  redirect("/system/backups?saved=1");
}

export async function markNotificationReadAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = String(formData.get("id") ?? "");
  if (id) {
    await prisma.notification.updateMany({
      where: { id, userId: user.id, readAt: null },
      data: { readAt: new Date() },
    });
  }
  revalidatePath("/system/notifications");
  revalidatePath("/dashboard");
}
