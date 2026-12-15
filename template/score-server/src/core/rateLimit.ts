export interface BucketLimits {
  // requests one caller (an address or a player) may send at once
  burst: number;
  // requests a second its bucket refills by
  perSecond: number;
  // callers held at once; past it the one heard from longest ago is forgotten, so a sweep of callers can't fill memory
  mostCallers: number;
}

interface Bucket {
  tokens: number;
  at: number;
}

// A token bucket per caller: true while the caller has a request left to spend.
export function bucketLimiter(limits: BucketLimits): (caller: string, now: number) => boolean {
  const buckets = new Map<string, Bucket>();
  return (caller, now) => {
    const held = buckets.get(caller);
    buckets.delete(caller);
    const tokens = held ? Math.min(limits.burst, held.tokens + ((now - held.at) / 1000) * limits.perSecond) : limits.burst;
    const oldest = buckets.keys().next();
    if (buckets.size >= limits.mostCallers && !oldest.done) buckets.delete(oldest.value);
    const allowed = tokens >= 1;
    buckets.set(caller, { tokens: allowed ? tokens - 1 : tokens, at: now });
    return allowed;
  };
}
