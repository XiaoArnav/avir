import type { Metadata } from 'next';
import { Analytics } from '@vercel/analytics/react';
import { MotionProvider } from '@/components/motion';
import './globals.css';

export const metadata: Metadata = {
  title: 'Avir — Atmospheric Intelligence & Air Quality Platform',
  description:
    'Avir is an open-source atmospheric intelligence platform combining 3D Earth visualization, multi-source air quality telemetry, deterministic exposure physics, and AI-assisted planning.',
  authors: [{ name: 'XiaoArnav', url: 'https://github.com/XiaoArnav' }],
  icons: {
    icon: '/favicon.svg',
    apple: '/logo.svg',
  },
  keywords: [
    'Avir',
    'Atmospheric Intelligence',
    'Urban Air Quality',
    'PM2.5',
    'AQI',
    'Multi-Source AQI',
    'CesiumJS',
    'Three.js',
    'Corsi-Rosenthal Box',
    'Exposure Planning',
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body className="antialiased min-h-screen flex flex-col transition-colors duration-200">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2 focus:bg-emerald-500 focus:text-black focus:font-semibold focus:rounded-md shadow-lg"
        >
          Skip to main content
        </a>
        <MotionProvider>
          {children}
        </MotionProvider>
        <Analytics />
      </body>
    </html>
  );
}
