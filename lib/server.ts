import 'server-only';
import type { Lang } from './data';

// Server-only provider adapters. Keys never leave the server.
const env = (k: string) => {
  const v = process.env[k]?.trim() || '';
  return v.startsWith('your_') ? '' : v; // unedited .env.example placeholders count as unset
};
export const status = () => ({ stt: !!env('GNANI_API_KEY'), tts: !!env('GNANI_API_KEY'), llm: !!env('GEMINI_API_KEY') });

const GNANI = 'https://api.vachana.ai';
const LANG_CODE: Record<Lang, string> = { te: 'te-IN', hi: 'hi-IN', en: 'en-IN' };

/** Gnani Prisma STT (REST, ≤30 s audio). Docs: https://docs.gnani.ai/api/STT/speech-to-text */
export async function gnaniStt(audio: Blob, lang: Lang): Promise<string> {
  const fd = new FormData();
  fd.append('audio_file', audio, 'speech.wav');
  fd.append('model', env('GNANI_STT_MODEL') || 'prisma-v3.0');
  fd.append('language_code', LANG_CODE[lang]);
  if (lang !== 'en') fd.append('format', 'codemix'); // keep English words (e.g. "cleaning") in Latin script
  const res = await fetch(`${GNANI}/stt/v3`, {
    method: 'POST',
    headers: { 'X-API-Key-ID': env('GNANI_API_KEY') },
    body: fd,
    signal: AbortSignal.timeout(30_000),
  });
  const json = (await res.json().catch(() => ({}))) as { success?: boolean; transcript?: string; error?: { message?: string } };
  if (!res.ok || !json.success) throw new Error(`Gnani STT ${res.status}: ${json.error?.message?.slice(0, 200) ?? 'failed'}`);
  return json.transcript ?? '';
}

/** Gnani Timbre TTS (REST). Returns WAV bytes. Docs: https://docs.gnani.ai/api/TTS/tts-inference */
export async function gnaniTts(text: string, lang: Lang): Promise<ArrayBuffer> {
  const res = await fetch(`${GNANI}/api/v1/tts/inference`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'X-API-Key-ID': env('GNANI_API_KEY') },
    body: JSON.stringify({
      text: text.slice(0, 600),
      model: env('GNANI_TTS_MODEL') || 'timbre-v3.0',
      voice: env('GNANI_TTS_VOICE') || 'Swathi',
      language: LANG_CODE[lang],
      speed: 1.0,
      audio_config: { sample_rate: 24000, num_channels: 1, sample_width: 2, encoding: 'linear_pcm', container: 'wav' },
    }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`Gnani TTS ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.arrayBuffer();
}

/** Gemini generateContent with JSON schema output. Tries a model chain because individual models can be overloaded. */
export async function geminiJson<T>(system: string, user: string, schema: object): Promise<{ data: T; model: string }> {
  const models = (env('GEMINI_MODELS') || 'gemini-3.6-flash,gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-3.5-flash').split(',').map((m) => m.trim()).filter(Boolean);
  let lastErr: unknown;
  const deadline = Date.now() + 25_000; // ponytail: total budget so the UI never waits >25 s before rule-based fallback
  for (const model of models) {
    const left = deadline - Date.now();
    if (left < 3000) break;
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env('GEMINI_API_KEY') },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [{ text: user }] }],
          generationConfig: { responseMimeType: 'application/json', responseSchema: schema, temperature: 0.1, thinkingConfig: { thinkingLevel: 'low' } },
        }),
        signal: AbortSignal.timeout(Math.min(7_000, left)),
      });
      if (!res.ok) throw new Error(`Gemini ${model} ${res.status}: ${(await res.text()).slice(0, 200)}`);
      const json = (await res.json()) as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] };
      const text = json.candidates?.[0]?.content?.parts?.filter((p) => !p.thought).map((p) => p.text ?? '').join('') ?? '';
      return { data: JSON.parse(text) as T, model };
    } catch (e) {
      lastErr = e;
      console.warn(String(e));
    }
  }
  throw lastErr ?? new Error('No Gemini model configured');
}
