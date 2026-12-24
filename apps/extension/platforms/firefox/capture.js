import { ScanError, identifyClip } from "./identify.js";
import { clipFromUrl } from "./remote-clip.js";

let port;
let request;

/** Firefox has no tab capture, so record the page's own media element. */
export async function start({ id, tabId, seconds, server }, emit) {
  await stop();
  let frames;
  try {
    await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      files: ["media-watch.js", "recorder.js", "page-recorder.js"],
    });
    frames = await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      func: () => globalThis.cutdeepPlaying?.() ?? 0,
    });
  } catch (cause) {
    throw new ScanError("unsupported-page", { cause });
  }
  const frame = frames.sort((a, b) => (b.result ?? 0) - (a.result ?? 0))[0];
  if (!frame?.result) throw new ScanError("nothing-playing");

  const active = chrome.tabs.connect(tabId, { frameId: frame.frameId, name: "cutdeep" });
  const controller = new AbortController();
  port = active;
  request = controller;

  let received = false;
  active.onDisconnect.addListener(() => {
    if (!received && !controller.signal.aborted) void emit({ id, event: "failed", reason: "interrupted" });
  });
  active.onMessage.addListener(async (message) => {
    if (message.type === "level") {
      void chrome.runtime.sendMessage(message).catch(() => {});
    } else if (message.type === "listening") {
      await emit({ id, event: "listening" });
    } else {
      received = true;
      try {
        if (message.type === "failed") throw new ScanError(message.reason);
        await emit({ id, event: "matching" });
        const clip = message.type === "remote"
          ? await clipFromUrl(message, seconds, controller.signal)
          : new Blob([message.buffer], { type: message.mimeType });
        const candidates = await identifyClip(clip, server, controller.signal);
        await emit({ id, event: "result", candidates });
      } catch (error) {
        if (controller.signal.aborted) return;
        if (!(error instanceof ScanError)) console.warn("CutDeep recording failed", error);
        await emit({
          id, event: "failed",
          reason: error instanceof ScanError ? error.message : "Could not read this tab's audio. Try again.",
        });
      }
    }
  });
  active.postMessage({ type: "record", seconds });
}

export async function stop() {
  request?.abort();
  port?.disconnect();
  request = undefined;
  port = undefined;
}
