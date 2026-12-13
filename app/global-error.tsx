'use client';
// Root-layout failures: same recovery screen, wrapped in its own <html>.
import ErrorScreen from './error';
import './globals.css';

export default function GlobalError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return <html lang="en"><body><ErrorScreen {...props} /></body></html>;
}
