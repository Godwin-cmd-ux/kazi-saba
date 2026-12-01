/**
 * Desktop operations are retried when a response is lost. By the time the retry
 * arrives, the server may already have applied the change, which would look
 * like a version conflict even though both sides agree. Comparing the payload
 * with the stored row turns those retries back into idempotent duplicates.
 */
export function recordSatisfiesPayload(
  record: Record<string, unknown> | null | undefined,
  payload: Record<string, unknown> | null | undefined,
): boolean {
  if (!record || !payload) return false;
  const entries = Object.entries(payload).filter(
    ([key, value]) => key !== "id" && value !== undefined,
  );
  if (entries.length === 0) return false;
  return entries.every(([key, value]) => sameValue(record[key], value));
}

function sameValue(current: unknown, next: unknown): boolean {
  if (next === null || next === undefined) return current === null || current === undefined;
  if (current === null || current === undefined) return false;

  if (next instanceof Date) {
    const currentTime =
      current instanceof Date ? current.getTime() : Date.parse(String(current));
    return Number.isFinite(currentTime) && currentTime === next.getTime();
  }
  if (typeof next === "object") {
    // Arrays and JSON columns compare by value.
    return JSON.stringify(current) === JSON.stringify(next);
  }
  if (typeof current === "object") {
    // Prisma Decimal and date-only values arrive as objects; compare their text.
    if (current instanceof Date) return current.getTime() === Date.parse(String(next));
    return String(current) === String(next);
  }
  if (typeof next === "boolean") return Boolean(current) === next;
  if (typeof next === "number") return Number(current) === next;
  return String(current) === String(next);
}
