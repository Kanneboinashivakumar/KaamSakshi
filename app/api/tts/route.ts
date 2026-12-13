import { gnaniTts, status } from '@/lib/server';
import type { Lang } from '@/lib/data';
import { guardPublic, handle } from '@/lib/http';

export async function POST(req: Request) {
  return handle(async () => {
  guardPublic(req, 'tts', 120, 8_000);
  if (!status().tts) return Response.json({ demo: true }, { status: 503 });
  const { text, lang } = (await req.json().catch(() => ({}))) as { text?: string; lang?: Lang };
  if (!text || typeof text !== 'string') return Response.json({ error: 'text required' }, { status: 400 });
  if (text.length > 1500) return Response.json({ error: 'too_long' }, { status: 413 }); // a few sentences is all the app ever reads aloud
  try {
    const wav = await gnaniTts(text, ['te', 'hi', 'en'].includes(lang as string) ? (lang as Lang) : 'te');
    return new Response(wav, { headers: { 'Content-Type': 'audio/wav', 'Cache-Control': 'private, max-age=3600' } });
  } catch (e) {
    console.error('tts failed:', (e as Error)?.name); // never log the text being spoken
    return Response.json({ error: 'TTS failed' }, { status: 502 });
  }
  });
}
