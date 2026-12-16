import type { Metadata, Viewport } from 'next';
import { Big_Shoulders, Inter, JetBrains_Mono } from 'next/font/google';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { dictionaries, isLang, LANGS } from '@/lib/i18n.ts';
import '../globals.css';

const display = Big_Shoulders({ subsets: ['latin'], weight: ['800'], variable: '--font-big-shoulders', display: 'swap', adjustFontFallback: false, fallback: ['Arial Narrow', 'sans-serif'] });
const sans = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });
const mono = JetBrains_Mono({ subsets: ['latin'], weight: ['400', '500'], variable: '--font-jetbrains', display: 'swap', preload: false });

interface Props {
  children: ReactNode;
  params: Promise<{ lang: string }>;
}

export const dynamicParams = false;

export function generateStaticParams() {
  return LANGS.map((lang) => ({ lang }));
}

export async function generateMetadata({ params }: Omit<Props, 'children'>): Promise<Metadata> {
  const { lang } = await params;
  if (!isLang(lang)) return {};
  const t = dictionaries[lang];
  return {
    title: t.metaTitle,
    description: t.metaDescription,
    // hreflang needs absolute URLs. SITE_URL is the public address once deployed.
    metadataBase: new URL(process.env.SITE_URL ?? 'http://localhost:3000'),
    alternates: {
      canonical: `/${lang}`,
      languages: { ...Object.fromEntries(LANGS.map((l) => [l, `/${l}`])), 'x-default': '/en' },
    },
    icons: { icon: '/icon.svg' },
  };
}

export const viewport: Viewport = { themeColor: '#0b0b0e', colorScheme: 'dark' };

export default async function RootLayout({ children, params }: Props) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  return (
    <html lang={lang} className={`${display.variable} ${sans.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
