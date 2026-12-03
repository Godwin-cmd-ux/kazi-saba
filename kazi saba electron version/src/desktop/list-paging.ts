/**
 * The main process caps one local list read at 5,000 rows (`parseListArgs`).
 * Pages ask for the whole register (up to 50,000 rows), so the bridge pages
 * through the local table instead of letting one oversized request fail and
 * silently fall back to the last server-rendered snapshot.
 */

export const MAX_PAGE_SIZE = 5_000;

export type ListPage = { limit: number; offset: number };

/** Reads `requestedLimit` rows from `startOffset`, `MAX_PAGE_SIZE` at a time. */
export async function listAllPages<T>(
  fetchPage: (page: ListPage) => Promise<T[]>,
  requestedLimit: number,
  startOffset = 0,
): Promise<T[]> {
  const target = Math.max(1, Math.floor(requestedLimit));
  const rows: T[] = [];
  let offset = Math.max(0, Math.floor(startOffset));

  while (rows.length < target) {
    const limit = Math.min(MAX_PAGE_SIZE, target - rows.length);
    const page = await fetchPage({ limit, offset });
    rows.push(...page);
    if (page.length < limit) break;
    offset += page.length;
  }

  return rows;
}
