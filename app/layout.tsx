import type { Metadata, Viewport } from 'next';
import { Fraunces, Noto_Sans, Noto_Sans_Telugu, Noto_Serif_Telugu, Noto_Sans_Devanagari } from 'next/font/google';
import { StoreProvider } from '@/lib/store';
import { LiveToast } from '@/components/LiveToast';
import { AutoTranslate } from '@/components/AutoTranslate';
import './globals.css';

const serif = Fraunces({ subsets: ['latin'], variable: '--f-serif', display: 'swap', axes: ['opsz'] });
const sans = Noto_Sans({ subsets: ['latin'], variable: '--f-sans', display: 'swap' });
const teSans = Noto_Sans_Telugu({ subsets: ['telugu'], variable: '--f-te-sans', display: 'swap', weight: ['400', '500', '600', '700'] });
const teSerif = Noto_Serif_Telugu({ subsets: ['telugu'], variable: '--f-te-serif', display: 'swap', weight: ['600', '700'], preload: false });
const deva = Noto_Sans_Devanagari({ subsets: ['devanagari'], variable: '--f-deva', display: 'swap', weight: ['400', '600', '700'], preload: false });

export const metadata: Metadata = {
  title: 'KaamSakshi — Your Work. Your Voice. Your Identity.',
  description: 'A voice-first work companion for women domestic and care workers. Hackathon prototype with demo data.',
  applicationName: 'KaamSakshi',
};

export const viewport: Viewport = { themeColor: '#fbf6ec', width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="te" className={`${serif.variable} ${sans.variable} ${teSans.variable} ${teSerif.variable} ${deva.variable}`}>
      <body>
        <a href="#main" className="sr-only">Skip to content</a>
        <StoreProvider>{children}<LiveToast /><AutoTranslate /></StoreProvider>
      </body>
    </html>
  );
}
