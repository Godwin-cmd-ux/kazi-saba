import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { prisma } from "@/lib/db";
import { DESKTOP_RELEASE_CHANNEL, DESKTOP_RELEASE_PLATFORM } from "@/lib/desktop/release";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Size of the pieces the installer is stored in (must match the publisher). */
const CHUNK_BYTES = 4 * 1024 * 1024;

async function* storedInstaller(version: string, chunkCount: number): AsyncGenerator<Buffer> {
  for (let index = 0; index < chunkCount; index += 1) {
    const asset = await prisma.desktopReleaseAsset.findUnique({
      where: { version_chunk: { version, chunk: index } },
      select: { bytes: true },
    });
    if (!asset) throw new Error(`Installer chunk ${index} is missing.`);
    yield Buffer.from(asset.bytes);
  }
}

/**
 * Serves a published installer. Assets stored in the database (the default,
 * durable across deployments) are streamed chunk by chunk; a build registered
 * with an external URL never reaches this route.
 */
export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const version = (url.searchParams.get("version") ?? "").trim();
  if (!/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(version)) {
    return new Response("Not found", { status: 404 });
  }

  const release = await prisma.desktopRelease.findUnique({ where: { version } });
  if (
    !release ||
    !release.publishedAt ||
    release.platform !== DESKTOP_RELEASE_PLATFORM ||
    release.channel !== DESKTOP_RELEASE_CHANNEL ||
    /^https?:\/\//i.test(release.downloadUrl)
  ) {
    return new Response("Not found", { status: 404 });
  }

  const headers = {
    "content-type": "application/octet-stream",
    "content-length": String(release.bytes),
    "content-disposition": `attachment; filename="${path.basename(release.fileName).replace(/"/g, "")}"`,
    "cache-control": "public, max-age=300",
    "x-content-type-options": "nosniff",
  };

  const chunkCount = await prisma.desktopReleaseAsset.count({ where: { version } });
  if (chunkCount > 0) {
    if (chunkCount !== Math.ceil(release.bytes / CHUNK_BYTES)) {
      return new Response("Installer storage is inconsistent.", { status: 503 });
    }
    const body = Readable.toWeb(
      Readable.from(storedInstaller(version, chunkCount)),
    ) as ReadableStream<Uint8Array>;
    return new Response(body, { status: 200, headers });
  }

  const normalized = path.normalize(`storage/releases/${path.basename(release.fileName)}`);
  if (!normalized.replace(/\\/g, "/").startsWith("storage/releases/")) {
    return new Response("Not found", { status: 404 });
  }
  const absolute = path.join(process.cwd(), ...normalized.split(/[\\/]/));

  try {
    await stat(absolute);
  } catch {
    return new Response("Installer not available on this server.", { status: 404 });
  }

  const body = Readable.toWeb(createReadStream(absolute)) as ReadableStream<Uint8Array>;
  return new Response(body, { status: 200, headers });
}
