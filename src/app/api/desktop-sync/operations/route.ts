import { authenticateDesktopRequest, noStoreHeaders } from "@/lib/desktop-sync/auth";
import { applyDesktopOperation, desktopOperationsRequestSchema } from "@/lib/desktop-sync/operations";
import { DESKTOP_SYNC_PROTOCOL_VERSION } from "@/lib/desktop-sync/protocol";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: noStoreHeaders() });
}

const MAX_BODY_CHARACTERS = 4_000_000;

/**
 * Receives a batch of offline operations from any module and applies them
 * transactionally (one operation at a time, in order so parent records are
 * created before children).
 *
 * The backend remains the authority: session, permission, resource
 * authorization, field validation, business constraints (unique/foreign keys),
 * version conflicts and audit logging all happen here.
 */
export async function POST(request: Request): Promise<Response> {
  const user = await authenticateDesktopRequest(request);
  if (!user) return json({ error: "unauthenticated" }, 401);

  let raw: unknown;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY_CHARACTERS) {
      return json({ error: "Payload too large" }, 413);
    }
    raw = JSON.parse(text);
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }

  const parsed = desktopOperationsRequestSchema.safeParse(raw);
  if (!parsed.success) {
    return json(
      {
        error: "Invalid synchronization batch",
        issues: parsed.error.issues.slice(0, 10).map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      422,
    );
  }

  const results = [];
  for (const operation of parsed.data.operations) {
    results.push(await applyDesktopOperation(user, operation));
  }

  return json({
    serverTime: new Date().toISOString(),
    protocolVersion: DESKTOP_SYNC_PROTOCOL_VERSION,
    results,
  });
}
