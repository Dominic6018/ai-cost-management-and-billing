import { REPOSITORY_URL } from "./product";

const API_URL = REPOSITORY_URL.replace(
  "https://github.com/",
  "https://api.github.com/repos/",
);
const KEEP_MS = 60 * 60 * 1000;
const TIMEOUT_MS = 2_000;

/**
 * Reads the repository's star count, asking GitHub at most once an hour per
 * server: it allows 60 anonymous requests an hour. A failure keeps the last
 * count, or null when there's none, and isn't retried until the hour is up.
 */
export function createStarCounter(
  fetcher: typeof fetch = fetch,
  now: () => number = Date.now,
): () => Promise<number | null> {
  let last: number | null = null;
  let askedAt = -Infinity;
  let pending: Promise<number | null> | null = null;

  const ask = async () => {
    try {
      const response = await fetcher(API_URL, {
        headers: { accept: "application/vnd.github+json" },
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (response.ok) {
        const { stargazers_count: count } = await response.json();
        if (Number.isSafeInteger(count) && count >= 0) last = count;
      }
    } catch {
      // The link works without the count.
    }
    return last;
  };

  return () => {
    if (!pending || now() - askedAt >= KEEP_MS) {
      askedAt = now();
      pending = ask();
    }
    return pending;
  };
}

export const getStarCount = createStarCounter();

/** 13, 999, 1.2K, 62.2K. */
export function formatStars(count: number): string {
  return new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(count);
}
