'use client';

import { useState } from 'react';
import type { Turn } from '@/lib/conversation.ts';
import { bandsOf, concertsOf, searchedByTag, setlistsOf } from '@/lib/derive.ts';
import type { Dict, Lang } from '@/lib/i18n.ts';
import { Markdown } from '@/lib/markdown.tsx';
import { BandCards, ConcertList } from './Evidence.tsx';
import { Info, StopSquare } from './icons.tsx';
import { Trace } from './Trace.tsx';
import { btn } from './ui.ts';

interface Props {
  turn: Turn;
  isLast: boolean;
  picked: string | null;
  onPick: (turnId: string, concertId: string) => void;
  onStop: () => void;
  onRetry: () => void;
  t: Dict;
  lang: Lang;
}

/** One question and everything that answers it. */
export function TurnView({ turn, isLast, picked, onPick, onStop, onRetry, t, lang }: Props) {
  const [copied, setCopied] = useState(false);
  const streaming = turn.status === 'streaming';
  const done = turn.status === 'done';
  const concerts = concertsOf(turn);
  const setlists = setlistsOf(turn);
  const bands = bandsOf(turn);

  const notice =
    turn.status === 'stopped'
      ? t.stopped
      : turn.status === 'error'
        ? `${t.error} ${turn.error ?? ''}`
        : turn.stop === 'max_steps'
          ? t.maxSteps
          : turn.stop === 'refusal'
            ? t.refused
            : null;

  async function copy() {
    await navigator.clipboard.writeText(turn.text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="flex flex-col gap-6" data-turn={turn.status}>
      <p className="max-w-[620px] self-end rounded-[16px_16px_4px_16px] border border-edge bg-raised px-[18px] py-3.5 break-words">{turn.question}</p>

      <article className="flex flex-col gap-5">
        <Trace turn={turn} t={t} lang={lang} />

        {(turn.text || streaming) && (
          <div className="flex max-w-[760px] flex-col gap-3 text-[17px] leading-[1.65] break-words" data-testid="answer">
            {turn.text ? <Markdown text={turn.text} /> : <p className="animate-pulse-soft text-muted">{t.thinking}</p>}
            {streaming && turn.text && <span aria-hidden="true" className="inline-block h-[1.1em] w-[9px] animate-caret bg-ember" />}
          </div>
        )}

        {notice && (
          <p role="status" className="rounded-xl border border-warn-line bg-warn-bg px-3.5 py-3 text-[13.5px] text-warn-text">
            {notice}
          </p>
        )}

        {done && <BandCards bands={bands} t={t} lang={lang} />}

        {done && bands.length > 0 && searchedByTag(turn) && (
          <div className="flex items-start gap-3 rounded-xl border border-warn-line bg-warn-bg px-3.5 py-3 text-[13.5px] text-warn-text">
            <Info />
            <span>{t.coverage}</span>
          </div>
        )}

        {done && (
          <ConcertList
            concerts={concerts}
            picked={picked}
            onPick={(id) => onPick(turn.id, id)}
            setlists={setlists}
            t={t}
            lang={lang}
          />
        )}

        {isLast && (
          <div className="flex flex-wrap gap-2.5">
            {streaming ? (
              <button type="button" onClick={onStop} className={`${btn} border-ember`}>
                <StopSquare />
                {t.stop}
              </button>
            ) : (
              <>
                {turn.text && (
                  <button type="button" onClick={copy} className={btn}>
                    {copied ? t.copied : t.copy}
                  </button>
                )}
                <button type="button" onClick={onRetry} className={btn}>
                  {t.retry}
                </button>
              </>
            )}
          </div>
        )}
      </article>
    </div>
  );
}
