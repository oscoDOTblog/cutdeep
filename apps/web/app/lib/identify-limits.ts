// Scans are open to everyone, so bound what one caller and all callers can use.
export const MAX_CLIP_BYTES = 10 * 1024 * 1024;
export const MAX_ACTIVE_SCANS = 8;
const WINDOW_MS = 60_000;

/** Count requests per caller in one-minute windows. */
export function createRateLimiter(limit: number, now: () => number = Date.now) {
  let windowStart = 0;
  let counts = new Map<string, number>();

  /** Returns 0 when allowed, or the seconds to wait. */
  return (caller: string): number => {
    const time = now();
    if (time - windowStart >= WINDOW_MS) {
      windowStart = time;
      counts = new Map();
    }
    const count = (counts.get(caller) ?? 0) + 1;
    counts.set(caller, count);
    return count > limit ? Math.ceil((windowStart + WINDOW_MS - time) / 1000) : 0;
  };
}

export function scansPerMinute(value: string | undefined): number {
  const limit = Number(value);
  return Number.isInteger(limit) && limit > 0 ? limit : 30;
}

/**
 * The address nearest to this server. A reverse proxy appends the address it
 * saw, so earlier entries in the header can be made up by the caller.
 */
export function callerAddress(headers: Headers): string {
  return headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "unknown";
}

/** Read a body, stopping as soon as it passes the limit. Returns null if it is too large. */
export async function readLimited(request: Request, limit = MAX_CLIP_BYTES): Promise<Blob | null> {
  if (Number(request.headers.get("content-length")) > limit) return null;
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return new Blob(chunks);
}
