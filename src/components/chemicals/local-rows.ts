import { expiryState, type ExpiryState } from "@/lib/chemicals/format";

/**
 * Shared helpers for the offline chemical screens. They mirror the server's
 * ledger rules (`@/lib/chemicals/ledger`) so a stock screen rebuilt from the
 * local snapshot shows the same on-hand and reserved quantities.
 */

export type LocalRow = Record<string, unknown>;

export function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export function toDateString(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (value instanceof Date) return value.toISOString();
  return null;
}

export function toNumber(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

/** RECEIPT and ADJUSTMENT_POSITIVE add stock; every other movement removes it. */
export function movementDelta(type: string, quantity: number): number {
  return type === "RECEIPT" || type === "ADJUSTMENT_POSITIVE" ? quantity : -quantity;
}

export type StockPosition = { onHand: number; reserved: number; available: number };

/**
 * On-hand comes from the movement ledger; reservations are issue lines still
 * awaiting approval plus chemical sales still awaiting clearance.
 */
export function computeStockPositions(rows: {
  movements: LocalRow[];
  issueLines: LocalRow[];
  issues: LocalRow[];
  sales: LocalRow[];
}): Map<string, StockPosition> {
  const positions = new Map<string, StockPosition>();
  const position = (batchId: string): StockPosition => {
    const current = positions.get(batchId);
    if (current) return current;
    const created = { onHand: 0, reserved: 0, available: 0 };
    positions.set(batchId, created);
    return created;
  };

  for (const movement of rows.movements) {
    const batchId = asString(movement.batchId);
    if (!batchId) continue;
    const entry = position(batchId);
    entry.onHand += movementDelta(asString(movement.type), toNumber(movement.quantity));
  }

  const pendingIssues = new Set(
    rows.issues
      .filter((issue) => asString(issue.status) === "PENDING")
      .map((issue) => asString(issue.id)),
  );
  for (const line of rows.issueLines) {
    if (!pendingIssues.has(asString(line.issueId))) continue;
    const batchId = asString(line.batchId);
    if (!batchId) continue;
    position(batchId).reserved += toNumber(line.quantity);
  }

  for (const sale of rows.sales) {
    if (asString(sale.status) !== "SUBMITTED") continue;
    const batchId = asString(sale.batchId);
    if (!batchId) continue;
    position(batchId).reserved += toNumber(sale.quantity);
  }

  for (const entry of positions.values()) {
    entry.available = Math.max(0, entry.onHand - entry.reserved);
  }
  return positions;
}

export function expiryOf(value: string | null): ExpiryState {
  return value ? expiryState(new Date(value)) : "NONE";
}
