'use client';
// Friendly recovery screen instead of Next's bare "couldn't load". After a new deploy an open tab can ask for
// JS chunks that no longer exist — that case reloads itself once (guarded so it can never loop).
import { useEffect } from 'react';

const STALE = /ChunkLoadError|Loading (CSS )?chunk|dynamically imported module|Importing a module script failed|Failed to load chunk/i;

export default function ErrorScreen({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
    if (!STALE.test(`${error?.name} ${error?.message}`)) return;
    const last = Number(sessionStorage.getItem('ks-reloaded') ?? 0);
    if (Date.now() - last > 30_000) { sessionStorage.setItem('ks-reloaded', String(Date.now())); location.reload(); }
  }, [error]);
  return (
    <main id="main" style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', padding: 24, background: '#fbf6ec', textAlign: 'center' }}>
      <div style={{ maxWidth: 360 }}>
        <h1 style={{ fontFamily: 'var(--f-serif, serif)', color: '#1d5b38', fontSize: 26, margin: '0 0 8px' }}>One moment…</h1>
        <p style={{ color: '#4a4a40', margin: '0 0 20px' }}>This screen didn’t load properly. Your saved work is safe.</p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
          <button className="btn btn-primary" onClick={() => reset()}>Try again</button>
          <button className="btn btn-ghost" onClick={() => location.reload()}>Reload</button>
        </div>
      </div>
    </main>
  );
}
