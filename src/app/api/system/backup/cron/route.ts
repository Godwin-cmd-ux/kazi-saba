import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { runBackup } from "@/lib/system/backup";
import { startOfCurrentEatDay } from "@/lib/system/backup-clock";
import { isBackupAutomationEnabled } from "@/lib/system/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function authorized(request: Request, secret: string): boolean {
  const headerSecret = request.headers.get("x-cron-secret");
  if (headerSecret && headerSecret === secret) return true;
  const authorization = request.headers.get("authorization") ?? "";
  return authorization.replace(/^Bearer\s+/i, "") === secret;
}

export async function POST(request: Request): Promise<NextResponse> {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    return NextResponse.json({ error: "Cron backups are not configured." }, { status: 404 });
  }
  if (!authorized(request, secret)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const mode = new URL(request.url).searchParams.get("mode") === "daily" ? "daily" : "force";
  if (mode === "daily") {
    if (!(await isBackupAutomationEnabled())) {
      return NextResponse.json({ ok: true, skipped: true, reason: "automation-disabled" });
    }
    const latest = await prisma.backupRecord.findFirst({
      where: { kind: "AUTOMATIC" },
      orderBy: { startedAt: "desc" },
      select: { startedAt: true },
    });
    if (latest && latest.startedAt >= startOfCurrentEatDay()) {
      return NextResponse.json({ ok: true, skipped: true });
    }
  }

  try {
    const record = await runBackup({ kind: "AUTOMATIC", actorEmail: "backup-cron@kazisaba.local" });
    return NextResponse.json({
      ok: record.status === "COMPLETED",
      id: record.id,
      seq: record.seq,
      storage: record.storage,
      schemaUrl: record.schemaUrl,
      seedUrl: record.seedUrl,
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : String(error) },
      { status: 500 },
    );
  }
}
