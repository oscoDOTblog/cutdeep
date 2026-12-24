import { fpUrl } from "../_proxy";
import {
  MAX_ACTIVE_SCANS, callerAddress, createRateLimiter, readLimited, scansPerMinute,
} from "../../lib/identify-limits";

const secondsToWait = createRateLimiter(scansPerMinute(process.env.IDENTIFY_PER_MINUTE));
let activeScans = 0;

function reject(status: number, detail: string, retryAfter?: number) {
  return Response.json({ detail }, {
    status,
    headers: retryAfter ? { "Retry-After": String(retryAfter) } : undefined,
  });
}

export async function POST(req: Request) {
  const wait = secondsToWait(callerAddress(req.headers));
  if (wait) return reject(429, "Too many scans from this network. Wait a minute and try again.", wait);

  const type = req.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("multipart/form-data")) {
    return reject(415, "Send the recording as a multipart form.");
  }
  let clip: Blob | null;
  try {
    clip = await readLimited(req);
  } catch {
    return reject(400, "The upload was interrupted. Try again.");
  }
  if (!clip) return reject(413, "Recordings must be 10 MB or smaller.");

  if (activeScans >= MAX_ACTIVE_SCANS) return reject(503, "CutDeep is busy. Try again in a few seconds.", 5);
  activeScans++;
  try {
    const upstream = await fetch(fpUrl("/identify"), {
      method: "POST",
      headers: { "Content-Type": type },
      body: clip,
      signal: AbortSignal.timeout(60_000),
    });
    const text = await upstream.text();
    return new Response(text || '{"detail":"empty reply from matching service"}', {
      status: upstream.status,
      headers: { "Content-Type": "application/json" },
    });
  } catch {
    return reject(502, "matching service unreachable — is fp-api running?");
  } finally {
    activeScans--;
  }
}
