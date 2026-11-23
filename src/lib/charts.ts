import { todayUtc } from "@/lib/hr/format";

export type DayBucket = { key: string; label: string };

export function recentDayBuckets(count: number, locale: string): DayBucket[] {
  const today = todayUtc();
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(today.getTime() - (count - 1 - index) * 86_400_000);
    return {
      key: date.toISOString().slice(0, 10),
      label: new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" }).format(date),
    };
  });
}

export function seriesStart(buckets: DayBucket[]): Date {
  return new Date(`${buckets[0].key}T00:00:00.000Z`);
}

function bucketIndex(buckets: DayBucket[], value: Date | null | undefined): number {
  if (!value) return -1;
  const key = new Date(value).toISOString().slice(0, 10);
  return buckets.findIndex((bucket) => bucket.key === key);
}

export function countByDay<T>(
  rows: T[],
  getDate: (row: T) => Date | null | undefined,
  buckets: DayBucket[],
): number[] {
  const totals = buckets.map(() => 0);
  for (const row of rows) {
    const index = bucketIndex(buckets, getDate(row));
    if (index >= 0) totals[index] += 1;
  }
  return totals;
}

export function sumByDay<T>(
  rows: T[],
  getDate: (row: T) => Date | null | undefined,
  getValue: (row: T) => number,
  buckets: DayBucket[],
): number[] {
  const totals = buckets.map(() => 0);
  for (const row of rows) {
    const index = bucketIndex(buckets, getDate(row));
    if (index >= 0) totals[index] += getValue(row);
  }
  return totals;
}
