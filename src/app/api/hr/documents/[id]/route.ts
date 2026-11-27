import { readFile } from "node:fs/promises";
import { getSessionUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { resolveStoredPath } from "@/lib/hr/documents";
import { canViewHrDocument } from "@/lib/hr/access";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  if (!user) {
    return new Response("Not found", { status: 404 });
  }

  const { id } = await params;
  const document = await prisma.hrDocument.findUnique({
    where: { id },
    select: {
      fileName: true,
      mimeType: true,
      storageKey: true,
      size: true,
      employeeId: true,
      externalContractId: true,
      performanceReport: { select: { employeeId: true } },
    },
  });
  if (!document || !canViewHrDocument(user, document)) return new Response("Not found", { status: 404 });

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
