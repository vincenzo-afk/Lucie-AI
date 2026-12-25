// Two audio paths:
//   1. Mic: hands-free capture that ends itself after a pause in speech
//   2. Voice: playback with a clock and live level for lip sync

const SPEECH_LEVEL = 0.025;
const PAUSE_MS = 1100;       // silence that ends an utterance
const MIN_SPEECH_MS = 180;   // shorter bursts are clicks and coughs
const RESTART_MS = 8000;     // drop buffered silence this often
const MAX_UTTERANCE_MS = 45000;

export function createAudioHandler() {
  const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  let mic = null;     // { stream, source, analyser }
  let capture = null; // the utterance being recorded
  let voice = null;   // { source, analyser, startedAt, duration }

  function rms(analyser) {
    const data = new Float32Array(analyser.fftSize);
    analyser.getFloatTimeDomainData(data);
    let sum = 0;
    for (const v of data) sum += v * v;
    return Math.sqrt(sum / data.length);
  }

  /** Browsers only allow sound after a user gesture; call this from one. */
  const unlock = () => audioCtx.resume();

  async function openMic() {
    if (mic) return;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    const source = audioCtx.createMediaStreamSource(stream), analyser = audioCtx.createAnalyser();
    analyser.fftSize = 512;
    source.connect(analyser);
    mic = { stream, source, analyser };
  }

  function closeMic() {
    cancelListening();
    if (!mic) return;
    mic.source.disconnect();
    mic.stream.getTracks().forEach((t) => t.stop());
    mic = null;
  }

  function newRecorder() {
    const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((t) => MediaRecorder.isTypeSupported(t));
    const recorder = new MediaRecorder(mic.stream, type ? { mimeType: type } : undefined), chunks = [];
    recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    recorder.start(250);
    return { recorder, chunks, at: performance.now() };
  }

  /** Resolves with { base64, mimeType } after one utterance, or null if cancelled. */
  function listen({ onLevel } = {}) {
    cancelListening();
    return new Promise((resolve) => {
      const me = capture = { ...newRecorder(), resolve, spoke: 0, quietAt: 0, last: performance.now(), timer: 0 };
      me.timer = setInterval(() => {
        const now = performance.now(), level = rms(mic.analyser), dt = now - me.last;
        me.last = now;
        onLevel?.(level);
        if (level > SPEECH_LEVEL) { me.spoke += dt; me.quietAt = 0; } else if (!me.quietAt) me.quietAt = now;
        const quiet = me.quietAt ? now - me.quietAt : 0;
        if (me.spoke >= MIN_SPEECH_MS && (quiet > PAUSE_MS || now - me.at > MAX_UTTERANCE_MS)) finish(me);
        else if (me.spoke < MIN_SPEECH_MS && quiet > PAUSE_MS && now - me.at > RESTART_MS) {
          me.recorder.stop();
          Object.assign(me, newRecorder(), { spoke: 0 });
        }
      }, 40);
    });
  }

  function finish(me) {
    clearInterval(me.timer);
    capture = null;
    me.recorder.onstop = async () => {
      const type = me.recorder.mimeType || 'audio/webm';
      me.resolve({ base64: await toBase64(new Blob(me.chunks, { type })), mimeType: type.split(';')[0] });
    };
    me.recorder.stop();
  }

  function cancelListening() {
    if (!capture) return;
    clearInterval(capture.timer);
    if (capture.recorder.state !== 'inactive') capture.recorder.stop();
    capture.resolve(null);
    capture = null;
  }

  function toBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(',')[1]);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  const decode = (base64) => audioCtx.decodeAudioData(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)).buffer);

  function play(buffer) {
    stopVoice();
    const source = audioCtx.createBufferSource(), analyser = audioCtx.createAnalyser();
    source.buffer = buffer;
    analyser.fftSize = 1024;
    source.connect(analyser).connect(audioCtx.destination);
    source.start();
    voice = { source, analyser, startedAt: audioCtx.currentTime, duration: buffer.duration };
  }

  function stopVoice() {
    if (!voice) return;
    voice.source.stop();
    voice.source.disconnect();
    voice = null;
  }

  return {
    unlock, openMic, closeMic, listen, cancelListening, decode, play, stopVoice,
    get unlocked() { return audioCtx.state === 'running'; },
    /** Seconds of voice actually heard so far. */
    voiceTime: () => (voice ? audioCtx.currentTime - voice.startedAt - (audioCtx.outputLatency || 0) : 0),
    voiceLevel: () => (voice ? rms(voice.analyser) : 0),
  };
}
