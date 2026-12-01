import { prisma } from "@/lib/db";
import { authenticateDesktopRequest, noStoreHeaders } from "@/lib/desktop-sync/auth";
import { DESKTOP_SYNC_PROTOCOL_VERSION } from "@/lib/desktop-sync/protocol";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: noStoreHeaders() });
}

/**
 * Connectivity probe for the desktop application. Unlike a plain internet
 * check this verifies the authenticated backend and its database, so the
 * desktop can distinguish "no internet" from "session expired" or "backend
 * unavailable".
 */
export async function GET(request: Request): Promise<Response> {
  const user = await authenticateDesktopRequest(request);
  if (!user) {
    return json({ status: "unauthenticated", protocolVersion: DESKTOP_SYNC_PROTOCOL_VERSION }, 401);
  }

  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch {
    return json({ status: "degraded", protocolVersion: DESKTOP_SYNC_PROTOCOL_VERSION }, 503);
  }

  return json({
    status: "ok",
    protocolVersion: DESKTOP_SYNC_PROTOCOL_VERSION,
    serverTime: new Date().toISOString(),
    user: { id: user.id, fullName: user.fullName },
  });
}
