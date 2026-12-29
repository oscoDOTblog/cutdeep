if (!globalThis.cutdeepPlaying) {
  // Prefer an element the listener can hear over a muted preview.
  const score = (element) => {
    if (element.paused || element.ended || element.readyState < 2) return 0;
    return element.muted || element.volume === 0 ? 1 : 2;
  };
  const ranked = () => [
    ...document.querySelectorAll("audio, video"),
    ...[...globalThis.cutdeepMedia].map((ref) => ref.deref()).filter(Boolean),
  ].map((element) => ({ element, score: score(element) })).sort((a, b) => b.score - a.score);

  globalThis.cutdeepPlaying = () => ranked()[0]?.score ?? 0;

  const record = async (port, seconds) => {
    const best = ranked()[0];
    if (!best?.score) {
      port.postMessage({ type: "failed", reason: "nothing-playing" });
      return;
    }
    const { element } = best;
    let recording;
    port.onDisconnect.addListener(() => recording?.cancel());
    // A page kept in the back/forward cache would otherwise hold the port open.
    window.addEventListener("pagehide", () => {
      recording?.cancel();
      port.disconnect();
    }, { once: true });
    try {
      const tracks = element.captureStream().getAudioTracks();
      if (!tracks.length) throw new Error("silent");
      recording = globalThis.cutdeepRecord(new MediaStream(tracks), {
        seconds,
        onStart: () => port.postMessage({ type: "listening" }),
        onLevel: (level) => port.postMessage({ type: "level", level }),
      });
      const clip = await recording.done;
      port.postMessage({ type: "clip", buffer: await clip.arrayBuffer(), mimeType: clip.type });
    } catch (error) {
      if (error.name === "SecurityError" && Number.isFinite(element.duration)) {
        // The file comes from another site. The background script can read the
        // same section when the extension has access to that host.
        port.postMessage({
          type: "remote", url: element.currentSrc, at: element.currentTime, duration: element.duration,
        });
        return;
      }
      port.postMessage({
        type: "failed",
        reason: error.name === "SecurityError" || error.name === "NotSupportedError" ? "blocked-audio"
          : error.message === "silent" ? "silent" : "interrupted",
      });
    }
  };

  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== "cutdeep") return;
    port.onMessage.addListener((message) => {
      if (message.type === "record") void record(port, message.seconds);
    });
  });
}
