import { notFound } from 'next/navigation';
import { Oracle } from '@/components/Oracle.tsx';
import { dictionaries, isLang } from '@/lib/i18n.ts';

export default async function Page({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  return (
    <>
      <Oracle lang={lang} />
      <footer className="mx-auto max-w-[1360px] px-4 pb-10 text-[13px] text-muted sm:px-8">{dictionaries[lang].footer}</footer>
    </>
  );
}
