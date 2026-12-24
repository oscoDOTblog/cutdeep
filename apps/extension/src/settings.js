export const DEFAULT_SERVER = "http://localhost:3000";
export const SCAN_LENGTHS = [10, 20];

/** Reduce an address the user typed to an http(s) origin, or null. */
export function serverOrigin(value) {
  try {
    const text = value.trim();
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `http://${text}`);
    return url.protocol === "http:" || url.protocol === "https:" ? url.origin : null;
  } catch {
    return null;
  }
}

/** Host permission pattern for a server. Match patterns cover every port. */
export function serverPattern(origin) {
  const { protocol, hostname } = new URL(origin);
  return `${protocol}//${hostname}/*`;
}

export async function getSettings() {
  const { server, seconds } = await chrome.storage.local.get(["server", "seconds"]);
  return {
    server: serverOrigin(server ?? "") ?? DEFAULT_SERVER,
    seconds: SCAN_LENGTHS.includes(seconds) ? seconds : SCAN_LENGTHS[0],
  };
}
