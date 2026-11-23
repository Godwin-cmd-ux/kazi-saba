import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { buildSeedSql, readSchemaSql } from "@/lib/system/backup-dump";
import {
  cloudinaryConfig,
  cloudinaryConfigHint,
  cloudinaryReady,
  uploadRaw,
} from "@/lib/system/cloudinary";

export type BackupKind = "AUTOMATIC" | "INDUCED";

export type BackupRunOptions = {
  kind: BackupKind;
  triggeredById?: string | null;
  actorEmail?: string;
  ipAddress?: string | null;
};

const SYSTEM_ACTOR = "backup-scheduler@kazisaba.local";

export async function runBackup(options: BackupRunOptions) {
  const record = await prisma.backupRecord.create({
    data: {
      kind: options.kind,
      triggeredById: options.triggeredById ?? null,
    },
  });

  try {
    const [schemaSql, seed] = await Promise.all([readSchemaSql(), buildSeedSql()]);

    const folder = ["storage", "backups", `backup-${record.seq}`];
    const schemaRelative = [...folder, "schema.sql"].join("/");
    const seedRelative = [...folder, "seed.sql"].join("/");
    const directory = path.join(process.cwd(), ...folder);
    await mkdir(directory, { recursive: true });
    await Promise.all([
      writeFile(path.join(directory, "schema.sql"), schemaSql, "utf8"),
      writeFile(path.join(directory, "seed.sql"), seed.sql, "utf8"),
    ]);

    const config = cloudinaryConfig();
    let storage = "LOCAL";
    let schemaUrl: string | null = null;
    let seedUrl: string | null = null;
    let cloudError: string | null = null;

    if (cloudinaryReady(config)) {
      const publicFolder = `kazi-saba-backups/backup-${record.seq}`;
      try {
        const [schemaUpload, seedUpload] = await Promise.all([
          uploadRaw({
            file: Buffer.from(schemaSql, "utf8"),
            publicId: `${publicFolder}/schema.sql`,
            config,
          }),
          uploadRaw({
            file: Buffer.from(seed.sql, "utf8"),
            publicId: `${publicFolder}/seed.sql`,
            config,
          }),
        ]);
        storage = "CLOUDINARY";
        schemaUrl = schemaUpload.url;
        seedUrl = seedUpload.url;
      } catch (error) {
        cloudError = error instanceof Error ? error.message : String(error);
      }
    } else {
      cloudError = cloudinaryConfigHint();
    }

    const completed = await prisma.backupRecord.update({
      where: { id: record.id },
      data: {
        status: "COMPLETED",
        completedAt: new Date(),
        schemaPath: schemaRelative,
        seedPath: seedRelative,
        schemaUrl,
        seedUrl,
        schemaBytes: Buffer.byteLength(schemaSql, "utf8"),
        seedBytes: seed.bytes,
        storage,
        cloudError,
      },
    });

    await recordAudit({
      actorId: options.triggeredById ?? null,
      actorEmail: options.actorEmail ?? SYSTEM_ACTOR,
      action: options.kind === "INDUCED" ? "system.backup.induce" : "system.backup.automatic",
      module: "system",
      entityType: "BackupRecord",
      entityId: record.id,
      description: `${options.kind === "INDUCED" ? "Induced" : "Automatic"} backup ${record.seq} completed (${storage}, ${seed.rows} rows across ${seed.tables} tables).`,
      newValue: { storage, schemaUrl, seedUrl, rows: seed.rows, tables: seed.tables },
      ipAddress: options.ipAddress ?? null,
    });

    return completed;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await prisma.backupRecord
      .update({
        where: { id: record.id },
        data: { status: "FAILED", completedAt: new Date(), error: message },
      })
      .catch(() => undefined);

    await recordAudit({
      actorId: options.triggeredById ?? null,
      actorEmail: options.actorEmail ?? SYSTEM_ACTOR,
      action: "system.backup.failed",
      module: "system",
      entityType: "BackupRecord",
      entityId: record.id,
      description: `Backup ${record.seq} failed: ${message}`,
      ipAddress: options.ipAddress ?? null,
    });

    throw error;
  }
}
