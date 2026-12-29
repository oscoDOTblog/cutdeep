import { ScanError } from "./identify.js";

/** Record the tab from an offscreen page, which outlives the popup. */
export async function start({ id, tabId, seconds, server }) {
  await stop();
  await chrome.offscreen.createDocument({
    url: "offscreen.html",
    reasons: ["USER_MEDIA"],
    justification: "Record a few seconds of the current tab to identify the music.",
  });
  let streamId;
  try {
    streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tabId });
  } catch (cause) {
    console.warn("CutDeep could not capture the tab", cause);
    throw new ScanError("unsupported-page", { cause });
  }
  await chrome.runtime.sendMessage({ type: "record", id, streamId, seconds, server });
}

/** Closing the page releases the tab's audio and cancels any upload. */
export async function stop() {
  const open = await chrome.runtime.getContexts({ contextTypes: ["OFFSCREEN_DOCUMENT"] });
  if (open.length) await chrome.offscreen.closeDocument().catch(() => {});
}
