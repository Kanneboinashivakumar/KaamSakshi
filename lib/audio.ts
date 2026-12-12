'use client';
// Microphone capture → 16 kHz mono WAV (Gnani STT does not accept WebM).
// Mic permission is requested only when the user taps record. Nothing records in the background.

export interface Recording {
  stop: () => Promise<Blob>;
  cancel: () => void;
}

export async function startRecording(onLevels: (levels: number[]) => void): Promise<Recording> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  const ctx = new AudioContext();
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 64;
  ctx.createMediaStreamSource(stream).connect(analyser);
  const rec = new MediaRecorder(stream);
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  rec.start();

  const buf = new Uint8Array(analyser.frequencyBinCount);
  let raf = 0;
  const tick = () => {
    analyser.getByteFrequencyData(buf);
    onLevels(Array.from(buf.slice(1, 12), (v) => v / 255));
    raf = requestAnimationFrame(tick);
  };
  tick();

  const cleanup = () => {
    cancelAnimationFrame(raf);
    stream.getTracks().forEach((t) => t.stop());
  };

  return {
    cancel() {
      if (rec.state !== 'inactive') rec.stop();
      cleanup();
      ctx.close();
    },
    stop: () =>
      new Promise<Blob>((resolve, reject) => {
        rec.onstop = async () => {
          cleanup();
          try {
            const decoded = await ctx.decodeAudioData(await new Blob(chunks, { type: rec.mimeType }).arrayBuffer());
            ctx.close();
            resolve(await toWav16k(decoded));
          } catch (e) {
            reject(e);
          }
        };
        rec.stop();
      }),
  };
}

async function toWav16k(input: AudioBuffer): Promise<Blob> {
  const rate = 16000;
  const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(input.duration * rate)), rate); // native resample + downmix
  const src = off.createBufferSource();
  src.buffer = input;
  src.connect(off.destination);
  src.start();
  const pcm = (await off.startRendering()).getChannelData(0);
  const view = new DataView(new ArrayBuffer(44 + pcm.length * 2));
  const w = (o: number, s: string) => [...s].forEach((c, i) => view.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); view.setUint32(4, 36 + pcm.length * 2, true); w(8, 'WAVE');
  w(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  w(36, 'data'); view.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 0x7fff, true);
  return new Blob([view], { type: 'audio/wav' });
}

export async function transcribe(wav: Blob, lang: string): Promise<{ transcript?: string; demo?: boolean; error?: string }> {
  const fd = new FormData();
  fd.append('audio', wav, 'speech.wav');
  fd.append('lang', lang);
  const res = await fetch('/api/stt', { method: 'POST', body: fd });
  return res.json().catch(() => ({ error: 'bad response' }));
}
