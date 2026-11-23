import { readFile } from "node:fs/promises";
import { getSessionUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { resolveStoredPath } from "@/lib/hr/documents";
import { hasPermission } from "@/lib/rbac";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  if (!user || !hasPermission(user, "management.documents.view")) {
    return new Response("Not found", { status: 404 });
  }

  const { id } = await params;
  const document = await prisma.hrDocument.findUnique({
    where: { id },
    select: { fileName: true, mimeType: true, storageKey: true, size: true },
  });
  if (!document) return new Response("Not found", { status: 404 });

  let data: Buffer;
  try {
    data = await readFile(resolveStoredPath(document.storageKey));
  } catch {
    return new Response("Not found", { status: 404 });
  }

  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": document.mimeType,
      "Content-Length": String(data.byteLength),
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(document.fileName)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
