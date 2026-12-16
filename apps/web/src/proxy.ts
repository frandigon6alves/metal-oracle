import { NextResponse, type NextRequest } from 'next/server';
import { langFromHeader } from '@/lib/i18n.ts';

/** `/` goes to the visitor's language. */
export function proxy(req: NextRequest) {
  const lang = langFromHeader(req.headers.get('accept-language'));
  return NextResponse.redirect(new URL(`/${lang}`, req.url), 307);
}

export const config = { matcher: ['/'] };
