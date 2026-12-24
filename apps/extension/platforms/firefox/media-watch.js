// Some players, SoundCloud's among them, play an <audio> that is never added to
// the page. Remember elements as they start so the recorder can find them.
if (!globalThis.cutdeepMedia) {
  const media = new Set();
  globalThis.cutdeepMedia = media;
  const prototype = window.wrappedJSObject.HTMLMediaElement.prototype;
  const play = prototype.play;
  exportFunction(function () {
    try {
      if (!this.isConnected) {
        for (const ref of media) {
          const element = ref.deref();
          if (!element || element === this) media.delete(ref);
        }
        media.add(new WeakRef(this));
      }
    } catch {
      // Playback must not depend on the recorder.
    }
    return Reflect.apply(play, this, []);
  }, prototype, { defineAs: "play" });
}
