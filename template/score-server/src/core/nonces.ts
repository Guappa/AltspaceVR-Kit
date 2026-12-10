// a nonce lives as long as the token it goes into could, plus a minute for the page to ask the app for that token
export const NONCE_LIFE_MS = 6 * 60_000;
// unused nonces cost memory, so a flood of asks is turned away rather than kept
export const MOST_OUTSTANDING_NONCES = 20_000;

export interface NonceBook {
  issue(now: number): string | null;
  spend(nonce: string, now: number): boolean;
}

// Only a nonce in the book is accepted and spending removes it, so a restart that empties the book refuses old tokens.
export function nonceBook(newNonce: () => string = () => crypto.randomUUID(), most = MOST_OUTSTANDING_NONCES): NonceBook {
  const expiresAt = new Map<string, number>();
  const forgetExpired = (now: number): void => {
    for (const [nonce, until] of expiresAt) if (until <= now) expiresAt.delete(nonce);
  };
  return {
    issue(now) {
      if (expiresAt.size >= most) forgetExpired(now);
      if (expiresAt.size >= most) return null;
      const nonce = newNonce();
      expiresAt.set(nonce, now + NONCE_LIFE_MS);
      return nonce;
    },
    spend(nonce, now) {
      const until = expiresAt.get(nonce);
      expiresAt.delete(nonce);
      return until !== undefined && until > now;
    },
  };
}
