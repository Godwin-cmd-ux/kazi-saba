/**
 * Helpers shared by the offline write modules, so the money, weight and
 * clearance-id rules are defined once and match the website's.
 */

/** Matches the website's `roundMoney`, including its float nudge. */
export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** Fine gold is stored to four decimal grams, exactly as the website does. */
export function roundGrams(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

/** Every claim a write raises is keyed by its source record: `fc-<id>`. */
export function clearanceId(sourceId: string): string {
  return `fc-${sourceId}`;
}
