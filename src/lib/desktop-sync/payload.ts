import { writableFieldsFor, type DesktopSyncResource } from "./resources";

/**
 * The local outbox stores whole rows, including server-owned columns. Only
 * writable fields may reach validation, so the server never rejects a desktop
 * payload for carrying `seq`, `createdById`, `createdAt` or `updatedAt`.
 */
export function pickWritable(definition: DesktopSyncResource, payload: unknown): unknown {
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) return payload;
  const allowed = new Set(writableFieldsFor(definition));
  return Object.fromEntries(
    Object.entries(payload as Record<string, unknown>).filter(
      ([key, value]) => key === "id" || (allowed.has(key) && value !== undefined),
    ),
  );
}
