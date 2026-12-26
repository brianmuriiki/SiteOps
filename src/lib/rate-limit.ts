interface Bucket {
  count: number;
  resetAt: number;
}

declare global {
  var __siteopsRateBuckets: Map<string, Bucket> | undefined;
}

function getBuckets(): Map<string, Bucket> {
  if (!globalThis.__siteopsRateBuckets) {
    globalThis.__siteopsRateBuckets = new Map();
  }
  return globalThis.__siteopsRateBuckets;
}

export function getClientIp(request: Request): string {
  const trustProxy =
    process.env.SITEOPS_TRUST_PROXY === "true" ||
    Boolean(process.env.VERCEL || process.env.VERCEL_ENV);

  if (trustProxy) {
    const forwarded = request.headers.get("x-forwarded-for");
    if (forwarded) {
      return forwarded.split(",")[0].trim().slice(0, 64) || "unknown";
    }
    const realIp = request.headers.get("x-real-ip");
    if (realIp) return realIp.trim().slice(0, 64) || "unknown";
  }

  const host = request.headers.get("host")?.trim();
  return host ? `host:${host.slice(0, 64)}` : "local";
}

export function checkRateLimit(
  key: string,
  maxAttempts: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const buckets = getBuckets();
  const now = Date.now();

  // Opportunistically prune expired entries
  if (buckets.size > 500) {
    for (const [k, v] of buckets.entries()) {
      if (v.resetAt <= now) buckets.delete(k);
    }
  }

  const existing = buckets.get(key);
  if (!existing || existing.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSec: 0 };
  }

  if (existing.count >= maxAttempts) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  buckets.set(key, existing);
  return { allowed: true, retryAfterSec: 0 };
}

export function clearRateLimit(key: string): void {
  getBuckets().delete(key);
}
