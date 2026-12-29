import { ScanError, identifyClip } from "./identify.js";

async function record({ id, streamId, seconds, server }) {
  const send = (event, detail) => chrome.runtime.sendMessage({ type: "capture", id, event, ...detail });
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { mandatory: { chromeMediaSource: "tab", chromeMediaSourceId: streamId } },
    });
    const recording = globalThis.cutdeepRecord(stream, {
      seconds,
      onStart: () => void send("listening"),
      onLevel: (level) => void chrome.runtime.sendMessage({ type: "level", level }).catch(() => {}),
    });
    // Chrome silences a captured tab, so play its audio back through this page.
    recording.source.connect(recording.context.destination);
    const clip = await recording.done;
    await send("matching");
    await send("result", { candidates: await identifyClip(clip, server) });
  } catch (error) {
    if (!(error instanceof ScanError)) console.warn("CutDeep recording failed", error);
    await send("failed", {
      reason: error instanceof ScanError || ["silent", "interrupted"].includes(error.message)
        ? error.message
        : "Could not listen to this tab. Reload the page and try again.",
    });
  }
}

chrome.runtime.onMessage.addListener((message) => {
  if (message.type === "record") void record(message);
});
