import { prisma } from "@/lib/db";
import { authenticateDesktopRequest, noStoreHeaders } from "@/lib/desktop-sync/auth";
import { serializeRow, versionFieldOf } from "@/lib/desktop-sync/models";
import {
  DESKTOP_SYNC_DEFAULT_PAGE_SIZE,
  DESKTOP_SYNC_PROTOCOL_VERSION,
} from "@/lib/desktop-sync/protocol";
import {
  canRead,
  prismaDelegateName,
  readableSelectFor,
  resourceDefinition,
  resourcesForUser,
  scopeFor,
} from "@/lib/desktop-sync/resources";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: noStoreHeaders() });
}

type FindManyDelegate = {
  findMany(args: Record<string, unknown>): Promise<Record<string, unknown>[]>;
};

/**
 * Authorized snapshot API.
 *
 * GET /api/desktop-sync            → manifest of resources this user may hold
 * GET /api/desktop-sync?resource=X → one page of that resource
 *
 * Only resources the authenticated user is authorized to read are advertised
 * or served; sensitive fields are removed from the Prisma query itself.
 */
export async function GET(request: Request): Promise<Response> {
  const user = await authenticateDesktopRequest(request);
  if (!user) return json({ error: "unauthenticated" }, 401);

  const url = new URL(request.url);
  const resourceName = url.searchParams.get("resource");

  if (!resourceName) {
    return json({
      protocolVersion: DESKTOP_SYNC_PROTOCOL_VERSION,
      serverTime: new Date().toISOString(),
      supportsIncremental: true,
      resources: resourcesForUser(user).map((definition) => ({ name: definition.name })),
    });
  }

  const definition = resourceDefinition(resourceName);
  if (!definition || !canRead(user, definition)) {
    return json({ error: "Resource not found" }, 404);
  }

  const cursor = url.searchParams.get("cursor");
  if (cursor && !/^[A-Za-z0-9_-]{1,64}$/.test(cursor)) {
    return json({ error: "Invalid cursor" }, 400);
  }

  const sinceRaw = url.searchParams.get("since");
  let since: Date | null = null;
  if (sinceRaw) {
    since = new Date(sinceRaw);
    if (Number.isNaN(since.getTime())) return json({ error: "Invalid since timestamp" }, 400);
  }

  const requestedLimit = Number(url.searchParams.get("limit"));
  const limit = Math.max(
    1,
    Math.min(
      Number.isFinite(requestedLimit) && requestedLimit > 0
        ? Math.trunc(requestedLimit)
        : DESKTOP_SYNC_DEFAULT_PAGE_SIZE,
      1000,
    ),
  );

  const scope = scopeFor(user, definition);
  if (scope === null) return json({ error: "Resource not found" }, 404);

  const where: Record<string, unknown> = { ...scope };
  const versionField = versionFieldOf(definition.name);
  if (since && versionField) {
    where[versionField] = { gt: since };
  }
  if (cursor) {
    where.id = { gt: cursor };
  }

  try {
    const delegate = (prisma as unknown as Record<string, FindManyDelegate | undefined>)[
      prismaDelegateName(definition.name)
    ];
    if (!delegate) return json({ error: "Resource not available" }, 503);

    const rows = await delegate.findMany({
      where,
      select: readableSelectFor(user, definition),
      orderBy: { id: "asc" },
      take: limit + 1,
    });

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const last = page[page.length - 1];
    const nextCursor = hasMore && last ? String(last.id) : null;

    return json({
      resource: definition.name,
      rows: page.map((row) => serializeRow(definition.name, row)),
      nextCursor,
      serverTime: new Date().toISOString(),
      full: !since,
    });
  } catch (error) {
    console.error(`[desktop-sync] snapshot failed for ${definition.name}`, error);
    return json({ error: "Snapshot could not be produced" }, 500);
  }
}
