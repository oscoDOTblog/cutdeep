// Scans use the same record shape as apps/web/app/lib/scans.ts.
export const MIN_LIBRARY_OVERLAP = 0.1;
const MAX_SCANS = 500;

export function toScan(candidate, ts) {
  return {
    ts,
    title: candidate.title,
    artist: candidate.artist ?? "",
    album: candidate.album ?? "",
    year: candidate.year ?? "",
    sourceUrl: candidate.source_url ?? "",
    conf: candidate.confidence,
    votes: candidate.votes,
    coverUrl: candidate.cover_url ?? "",
    matchStatus: candidate.match_status ?? "possible",
    bandcampTrackId: candidate.bandcamp_track_id,
  };
}

export async function loadScans() {
  const { library } = await chrome.storage.local.get("library");
  return Array.isArray(library) ? library : [];
}

/** Save the top result when it clears the web app's threshold. */
export async function saveTopResult(candidates, ts) {
  const top = candidates[0];
  if (!top || !(top.confidence > MIN_LIBRARY_OVERLAP)) return false;
  const library = [toScan(top, ts), ...await loadScans()].slice(0, MAX_SCANS);
  await chrome.storage.local.set({ library });
  return true;
}

export async function removeScan(ts) {
  const library = (await loadScans()).filter((scan) => scan.ts !== ts);
  await chrome.storage.local.set({ library });
  return library;
}
