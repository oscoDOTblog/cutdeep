// Mirrors apps/web/app/components/ListenOn.tsx.
const SEARCH_HOSTS = new Set([
  "music.amazon.com",
  "music.apple.com",
  "itunes.apple.com",
  "open.spotify.com",
  "spotify.link",
  "music.youtube.com",
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "youtu.be",
  "www.youtube-nocookie.com",
]);

export function webUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url : null;
  } catch {
    return null;
  }
}

/** One direct link to the source, or a set of music service searches. */
export function listenLinks({ artist, title, sourceUrl }) {
  const source = webUrl(sourceUrl);
  if (!source) return [];
  const parts = [artist, title].map((part) => (part ?? "").trim()).filter(Boolean);
  if (!SEARCH_HOSTS.has(source.hostname) || !parts.length) {
    return [{ name: "Open track", url: source.href }];
  }
  const query = parts.join(" ");
  const encoded = encodeURIComponent(query);
  return [
    { name: "Amazon Music", url: `https://music.amazon.com/search/${encodeURIComponent(parts.join(" - "))}` },
    { name: "Apple Music", url: `https://music.apple.com/us/search?term=${encoded}` },
    { name: "Spotify", url: `https://open.spotify.com/search/${encoded}` },
    { name: "YouTube Music", url: `https://music.youtube.com/search?${new URLSearchParams({ q: query })}` },
  ];
}
