import { ScanError } from "./identify.js";

const RATE = 11025; // The fingerprint service's working sample rate.
const MAX_BYTES = 80 * 1024 * 1024;
// Pages supply these URLs, so only read from hosts known to serve music files.
const MEDIA_HOST = /(^|\.)bcbits\.com$/;

/** Start of the section to read, kept inside the track. */
export function clipStart(at, duration, seconds) {
  return Math.max(0, Math.min(at, duration - seconds));
}

export function wav(samples, rate) {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (offset, value) => [...value].forEach((char, i) => view.setUint8(offset + i, char.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((sample, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, sample)) * 32767, true));
  return new Blob([view.buffer], { type: "audio/wav" });
}

/** Read the section of a media file that the tab is playing. */
export async function clipFromUrl({ url, at, duration }, seconds, signal) {
  const source = URL.canParse(url) ? new URL(url) : null;
  if (source?.protocol !== "https:" || !MEDIA_HOST.test(source.hostname)) throw new ScanError("blocked-audio");
  const response = await fetch(source, { credentials: "omit", signal });
  if (!response.ok || Number(response.headers.get("content-length")) > MAX_BYTES) throw new ScanError("blocked-audio");
  const audio = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await response.arrayBuffer());
  const start = Math.floor(clipStart(at, duration, seconds) * RATE);
  const mono = new Float32Array(Math.max(0, Math.min(seconds * RATE, audio.length - start)));
  for (let channel = 0; channel < audio.numberOfChannels; channel++) {
    const samples = audio.getChannelData(channel);
    for (let i = 0; i < mono.length; i++) mono[i] += samples[start + i] / audio.numberOfChannels;
  }
  return wav(mono, RATE);
}
