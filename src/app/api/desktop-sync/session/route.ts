import { authenticateDesktopSession, noStoreHeaders } from "@/lib/desktop-sync/auth";
import { buildDesktopSessionPayload } from "@/lib/desktop-sync/session-payload";
import { DESKTOP_SYNC_PROTOCOL_VERSION } from "@/lib/desktop-sync/protocol";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: noStoreHeaders() });
}

/**
 * Returns the authenticated identity the desktop may cache for offline
 * session recovery. The server remains the authority: this payload is only an
 * identity hint and the expiry bound; every sync request is re-authorized.
 */
export async function GET(request: Request): Promise<Response> {
  const session = await authenticateDesktopSession(request);
  if (!session) return json({ error: "unauthenticated" }, 401);

  return json({
    protocolVersion: DESKTOP_SYNC_PROTOCOL_VERSION,
    ...buildDesktopSessionPayload(session.user, session.expiresAt),
  });
}
