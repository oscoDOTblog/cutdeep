import * as capture from "./capture.js";
import { ScanError } from "./identify.js";
import { saveTopResult } from "./library.js";
import { getSettings } from "./settings.js";

const IDLE = { phase: "idle" };
const ACTIVE = new Set(["starting", "listening", "matching"]);
const FAILURES = {
  silent: "No sound came from this tab. Press play, check that the player is not muted, and try again.",
  interrupted: "The audio stopped before the scan finished. Try again.",
  "nothing-playing": "Nothing is playing in this tab. Press play and try again. If a track is already playing, pause it and press play once more.",
  "blocked-audio": "This site does not let Firefox read its audio. Try the scan in Chrome.",
  "unsupported-page": "CutDeep cannot listen to this page. Open the tab with the music and try again.",
};

// The scan lives in session storage, so it survives the popup closing and the
// background script being suspended.
async function currentScan() {
  return (await chrome.storage.session.get("scan")).scan ?? IDLE;
}

// Run updates one at a time so a cancel cannot be overwritten by a late event.
let queue = Promise.resolve();
function update(change) {
  const run = queue.then(async () => {
    const next = await change(await currentScan());
    if (next) await chrome.storage.session.set({ scan: next });
    return next;
  });
  queue = run.catch((error) => console.error("CutDeep could not update the scan", error));
  return run;
}

async function badge(text) {
  await chrome.action.setBadgeBackgroundColor({ color: "#f5a800" });
  await chrome.action.setBadgeText({ text });
}

async function popupIsOpen() {
  return (await chrome.runtime.getContexts({ contextTypes: ["POPUP"] })).length > 0;
}

async function finish(id, build) {
  const finished = await update(async (scan) => (scan.id === id && ACTIVE.has(scan.phase) ? build(scan) : null));
  if (!finished) return;
  await capture.stop();
  await badge(await popupIsOpen() ? "" : finished.candidates?.length ? "1" : "!");
}

function fail(id, reason) {
  return finish(id, () => ({ id, phase: "done", candidates: [], error: FAILURES[reason] ?? reason }));
}

/** Events from the recorder: listening, matching, result, and failed. */
async function onCapture({ id, event, candidates, reason }) {
  if (event === "listening" || event === "matching") {
    await update((scan) => (scan.id === id && ACTIVE.has(scan.phase)
      ? { ...scan, phase: event, startedAt: event === "listening" ? Date.now() : scan.startedAt }
      : null));
  } else if (event === "result") {
    await finish(id, async () => {
      let saved;
      try {
        saved = await saveTopResult(candidates, Date.now()) ? "saved" : undefined;
      } catch {
        saved = "failed";
      }
      return { id, phase: "done", candidates, saved };
    });
  } else if (event === "failed") {
    await fail(id, reason);
  }
}

async function start(tabId) {
  const { server, seconds } = await getSettings();
  const id = crypto.randomUUID();
  const scan = await update((current) => (ACTIVE.has(current.phase) ? null : { id, phase: "starting", seconds }));
  if (!scan) return;
  await badge("…");
  try {
    await capture.start({ id, tabId, seconds, server }, onCapture);
  } catch (error) {
    if (!(error instanceof ScanError)) console.error("CutDeep could not start listening", error);
    await fail(id, error instanceof ScanError ? error.message : "Could not listen to this tab. Reload the page and try again.");
  }
}

async function reset() {
  await update(() => IDLE);
  await capture.stop();
  await badge("");
}

chrome.runtime.onMessage.addListener((message, _sender, respond) => {
  const task = message.type === "start" ? start(message.tabId)
    : message.type === "reset" ? reset()
    : message.type === "capture" ? onCapture(message)
    : null;
  if (!task) return;
  task.catch((error) => console.error("CutDeep background error", error)).finally(() => respond());
  return true;
});
