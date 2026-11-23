"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { clientInfoFromHeaders, requireUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/rbac";
import { recordAudit } from "@/lib/audit";
import { cloudinaryConfig, cloudinaryReady, uploadRaw } from "@/lib/system/cloudinary";
import { BACKUP_AUTO_KEY, setSystemSetting } from "@/lib/system/settings";

function text(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

export async function saveOperationsAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  if (!hasPermission(user, "settings.manage")) {
    redirect("/system/settings?error=denied");
  }

  const enabled = text(formData, "backups.autoEnabled") !== "false";
  await setSystemSetting(BACKUP_AUTO_KEY, enabled ? "true" : "false", user.id);

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "system.settings.update",
    module: "settings",
    entityType: "SystemSetting",
    entityId: BACKUP_AUTO_KEY,
    description: `Set automatic midnight backups to ${enabled ? "enabled" : "disabled"}.`,
    oldValue: { [BACKUP_AUTO_KEY]: enabled ? "false" : "true" },
    newValue: { [BACKUP_AUTO_KEY]: enabled ? "true" : "false" },
    ipAddress: clientInfoFromHeaders(await headers()).ipAddress ?? null,
  });

  revalidatePath("/system/settings");
  redirect("/system/settings?saved=1");
}

export async function sendTestUploadAction(): Promise<void> {
  const user = await requireUser();
  if (!hasPermission(user, "settings.manage")) {
    redirect("/system/settings?error=denied");
  }

  const config = cloudinaryConfig();
  if (!cloudinaryReady(config)) {
    redirect("/system/settings?error=cloud");
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  try {
    await uploadRaw({
      file: Buffer.from(`KAZI SABA IMS connectivity probe ${timestamp}`),
      publicId: `kazi-saba-backups/connectivity-probe-${timestamp}`,
      config,
    });
  } catch {
    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: "system.integration.test",
      module: "settings",
      description: "Cloudinary connectivity test failed.",
      newValue: { cloudinary: "FAILED" },
      ipAddress: clientInfoFromHeaders(await headers()).ipAddress ?? null,
    });
    redirect("/system/settings?error=test");
  }

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "system.integration.test",
    module: "settings",
    description: "Cloudinary connectivity test succeeded.",
    newValue: { cloudinary: "OK", cloudName: config.cloudName },
    ipAddress: clientInfoFromHeaders(await headers()).ipAddress ?? null,
  });

  revalidatePath("/system/settings");
  redirect("/system/settings?tested=1");
}
