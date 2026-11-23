type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();

export function isRateLimited(key: string): { limited: boolean; retryAfterSeconds: number } {
  const bucket = buckets.get(key);
  if (!bucket) return { limited: false, retryAfterSeconds: 0 };
  if (bucket.resetAt <= Date.now()) {
    buckets.delete(key);
    return { limited: false, retryAfterSeconds: 0 };
  }
  return {
    limited: bucket.count >= 5,
    retryAfterSeconds: Math.ceil((bucket.resetAt - Date.now()) / 1000),
  };
}

export function recordFailure(key: string, windowSeconds: number = 600): void {
  const now = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowSeconds * 1000 });
    return;
  }
  bucket.count += 1;

  if (buckets.size > 5000) {
    for (const [bucketKey, value] of buckets) {
      if (value.resetAt <= now) buckets.delete(bucketKey);
    }
  }
}

export function clearFailures(key: string): void {
  buckets.delete(key);
}
