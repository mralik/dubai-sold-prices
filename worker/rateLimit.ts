// A limit on questions that all copies of the Worker in a Cloudflare location share.
// The one in server/app.ts is counted separately by each copy, so it's only a first line.
// Cloudflare's count is approximate, and is kept per location rather than worldwide.

import { passOf } from "./human";

export interface RateLimiter { limit(options: { key: string }): Promise<{ success: boolean }> }

/**
 * The visitor's human-check pass, so people sharing one address (an office, a mobile network)
 * don't use up each other's questions. Without a pass, the address.
 */
const visitorKey = (request: Request): string => {
  const pass = passOf(request);
  return pass ? `pass:${pass}` : `ip:${request.headers.get("cf-connecting-ip") ?? "local"}`;
};

/** False when this visitor has asked too much. A limiter that isn't set up, or fails, never blocks a question. */
export async function withinLimit(request: Request, limiter: RateLimiter | undefined): Promise<boolean> {
  if (!limiter) return true;
  try {
    return (await limiter.limit({ key: visitorKey(request) })).success;
  } catch (error) {
    console.error("rate limit check failed:", error);
    return true;
  }
}
