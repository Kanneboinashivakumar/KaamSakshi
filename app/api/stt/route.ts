import { gnaniStt, status } from '@/lib/server';
import type { Lang } from '@/lib/data';
import { guardPublic, handle } from '@/lib/http';

export async function POST(req: Request) {
  return handle(async () => {
  guardPublic(req, 'stt', 20, 4_500_000);
  if (!status().stt) return Response.json({ demo: true, error: 'STT not configured' }, { status: 503 });
  const fd = await req.formData();
  const audio = fd.get('audio');
  const lang = (['te', 'hi', 'en'].includes(String(fd.get('lang'))) ? fd.get('lang') : 'te') as Lang;
  if (!(audio instanceof Blob) || audio.size < 1000 || audio.size > 4_000_000) return Response.json({ error: 'Invalid audio' }, { status: 400 });
  try {
    return Response.json({ transcript: await gnaniStt(audio, lang), provider: 'gnani' });
  } catch (e) {
    console.error('stt failed:', (e as Error)?.name); // never log audio or transcript content
    return Response.json({ error: 'Transcription failed' }, { status: 502 });
  }
  });
}
