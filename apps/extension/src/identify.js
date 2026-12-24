/** An error whose message is written for the person using the extension. */
export class ScanError extends Error {}

/** Send a clip through the same endpoint as the web app's Home scan. */
export async function identifyClip(blob, server, signal) {
  const body = new FormData();
  body.append("file", blob, "clip");
  const timeout = AbortSignal.timeout(60_000);
  let response;
  let data;
  try {
    response = await fetch(`${server}/api/identify`, {
      method: "POST",
      body,
      credentials: "omit",
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch (cause) {
    throw new ScanError(`Could not reach CutDeep at ${server}. Check that it is running, or change the address in Settings.`, { cause });
  }
  try {
    data = await response.json();
  } catch (cause) {
    throw new ScanError(`${server} did not answer like a CutDeep server. Check the address in Settings.`, { cause });
  }
  if (response.status === 429 || response.status === 503) {
    throw new ScanError(typeof data?.detail === "string" ? data.detail : "CutDeep is busy. Try again soon.");
  }
  if (!response.ok || !Array.isArray(data.candidates)) {
    throw new ScanError("Could not match the recording. Try again.", { cause: data?.detail });
  }
  return data.candidates;
}
