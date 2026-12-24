// A classic script, because Firefox content scripts cannot be modules.
// It is shared by Chrome's offscreen page and Firefox's in-page recorder.
globalThis.cutdeepRecord ??= function cutdeepRecord(stream, { seconds, onStart, onLevel }) {
  const MIN_SECONDS = 5;
  const context = new AudioContext();
  const analyser = context.createAnalyser();
  const source = context.createMediaStreamSource(stream);
  source.connect(analyser);
  void context.resume().catch(() => {});

  const samples = new Float32Array(analyser.fftSize);
  let level = 0;
  let measured = false;
  let heard = false;
  function readLevel() {
    if (context.state !== "running") return null;
    analyser.getFloatTimeDomainData(samples);
    let sum = 0;
    for (const sample of samples) sum += sample * sample;
    const db = 10 * Math.log10(sum / samples.length);
    level = Math.max(0, Math.min(1, (db + 55) / 43), level * 0.75);
    measured = true;
    heard ||= db > -70;
    return level;
  }

  let timer;
  function release() {
    clearInterval(timer);
    stream.getTracks().forEach((track) => track.stop());
    void context.close().catch(() => {});
  }

  const recorder = new MediaRecorder(stream);
  const chunks = [];
  const done = new Promise((resolve, reject) => {
    let started = 0;
    recorder.ondataavailable = (event) => {
      if (event.data.size) chunks.push(event.data);
    };
    recorder.onerror = () => {
      release();
      reject(new Error("interrupted"));
    };
    recorder.onstop = () => {
      const elapsed = (performance.now() - started) / 1000;
      release();
      if (measured && !heard) reject(new Error("silent"));
      else if (elapsed < MIN_SECONDS) reject(new Error("interrupted"));
      else resolve(new Blob(chunks, { type: recorder.mimeType }));
    };
    try {
      recorder.start();
    } catch (error) {
      release();
      reject(error);
      return;
    }
    started = performance.now();
    onStart();
    timer = setInterval(() => {
      onLevel(readLevel());
      if (performance.now() - started >= seconds * 1000 && recorder.state !== "inactive") recorder.stop();
    }, 100);
  });

  return { done, context, source, cancel: release };
};
