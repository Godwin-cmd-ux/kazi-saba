import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { hasPermission } from "@/lib/rbac";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const user = await requireUser();
  if (!hasPermission(user, "system.backups.view")) {
    return new NextResponse("Forbidden", { status: 403 });
  }

  const { id } = await context.params;
  const file = new URL(request.url).searchParams.get("file") === "seed" ? "seed" : "schema";
  const record = await prisma.backupRecord.findUnique({ where: { id } });
  if (!record) return new NextResponse("Backup not found", { status: 404 });

  const cloudUrl = file === "seed" ? record.seedUrl : record.schemaUrl;
  if (cloudUrl) return NextResponse.redirect(cloudUrl);

  const relative = file === "seed" ? record.seedPath : record.schemaPath;
  if (!relative) return new NextResponse("Artifact missing", { status: 404 });

  const normalized = path.normalize(relative).replace(/\\/g, "/");
  if (!normalized.startsWith("storage/backups/")) {
    return new NextResponse("Artifact missing", { status: 404 });
  }

  try {
    const buffer = await readFile(path.join(process.cwd(), ...normalized.split("/")));
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "content-type": "application/sql; charset=utf-8",
        "content-disposition": `attachment; filename="kazi-saba-backup-${record.seq}-${file}.sql"`,
        "cache-control": "no-store",
      },
    });
  } catch {
    return new NextResponse("Artifact missing", { status: 404 });
  }
}
