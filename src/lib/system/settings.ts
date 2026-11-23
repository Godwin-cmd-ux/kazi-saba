import { prisma } from "@/lib/db";

export const BACKUP_AUTO_KEY = "backups.autoEnabled";

const DEFAULTS: Record<string, string> = {
  [BACKUP_AUTO_KEY]: "true",
};

export async function getSystemSettings(): Promise<Record<string, string>> {
  const rows = await prisma.systemSetting.findMany();
  const values = { ...DEFAULTS };
  for (const row of rows) values[row.key] = row.value;
  return values;
}

export async function setSystemSetting(
  key: string,
  value: string,
  updatedById?: string | null,
): Promise<void> {
  await prisma.systemSetting.upsert({
    where: { key },
    update: { value, updatedById: updatedById ?? null },
    create: { key, value, updatedById: updatedById ?? null },
  });
}

export async function isBackupAutomationEnabled(): Promise<boolean> {
  const row = await prisma.systemSetting.findUnique({ where: { key: BACKUP_AUTO_KEY } });
  return row ? row.value !== "false" : true;
}
