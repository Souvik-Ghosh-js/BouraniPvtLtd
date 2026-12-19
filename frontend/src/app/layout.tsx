import type { Metadata, Viewport } from 'next';
import { GeistSans } from 'geist/font/sans';
import { GeistMono } from 'geist/font/mono';
import Providers from '@/components/Providers';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Bourani ERP', template: '%s · Bourani ERP' },
  description: 'Warehouse management & franchise POS billing — Bourani Pvt. Ltd.',
};

export const viewport: Viewport = { themeColor: '#861d42' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body className="font-sans">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
