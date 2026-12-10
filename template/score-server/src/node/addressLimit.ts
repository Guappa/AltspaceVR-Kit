export interface BucketLimits {
  // requests one address may send at once
  burst: number;
  // requests a second its bucket refills by
  perSecond: number;
  // addresses held at once; past it the one heard from longest ago is forgotten, so a sweep of addresses can't fill memory
  mostAddresses: number;
}

interface Bucket {
  tokens: number;
  at: number;
}

// A token bucket per address: true while the address has a request left to spend.
export function addressLimiter(limits: BucketLimits): (address: string, now: number) => boolean {
  const buckets = new Map<string, Bucket>();
  return (address, now) => {
    const held = buckets.get(address);
    buckets.delete(address);
    const tokens = held ? Math.min(limits.burst, held.tokens + ((now - held.at) / 1000) * limits.perSecond) : limits.burst;
    const oldest = buckets.keys().next();
    if (buckets.size >= limits.mostAddresses && !oldest.done) buckets.delete(oldest.value);
    const allowed = tokens >= 1;
    buckets.set(address, { tokens: allowed ? tokens - 1 : tokens, at: now });
    return allowed;
  };
}
