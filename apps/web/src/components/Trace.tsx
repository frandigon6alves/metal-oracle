'use client';

import { useId, useState } from 'react';
import type { Turn } from '@/lib/conversation.ts';
import { argChips, resultLine, sourceOf } from '@/lib/derive.ts';
import type { Dict, Lang } from '@/lib/i18n.ts';
import { Check, Chevron, Cross, Pulse } from './icons.tsx';

export function seconds(ms: number, lang: Lang): string {
  return `${new Intl.NumberFormat(lang, { maximumFractionDigits: 1, minimumFractionDigits: 1 }).format(ms / 1000)} s`;
}

/** Every lookup the agent made for one question: tool, source, input, what came back, how long. */
export function Trace({ turn, t, lang }: { turn: Turn; t: Dict; lang: Lang }) {
  const [open, setOpen] = useState(true);
  const listId = useId();
  const streaming = turn.status === 'streaming';

  const parts = [t.lookups(turn.tools.length)];
  if (streaming) parts.push(`${t.running.toLowerCase()}…`);
  else if (turn.stats) {
    parts.push(seconds(turn.stats.ms, lang));
    if (turn.stats.costUsd > 0) parts.push(`$${turn.stats.costUsd.toFixed(4)}`);
  }
  if (turn.model) parts.push(turn.model);

  return (
    <div className="rounded-[14px] border border-line bg-panel">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls={listId}
        className="flex min-h-13 w-full cursor-pointer flex-wrap items-center gap-3 px-4 py-2.5 text-left"
      >
        <Pulse />
        <span className="font-semibold">{t.trace}</span>
        <span className="font-mono text-[12.5px] text-muted">{parts.join(' · ')}</span>
        <span className="flex-auto" />
        <span className="text-[13px] text-muted">{open ? t.hide : t.show}</span>
        <Chevron open={open} />
      </button>
      {open && turn.tools.length > 0 && (
        <ol id={listId} className="flex flex-col gap-2 px-4 pb-3.5">
          {turn.tools.map((run) => (
            <li
              key={run.id}
              className="grid animate-rise grid-cols-[28px_minmax(0,1fr)_auto] items-start gap-3 rounded-[10px] border border-line bg-well p-3"
            >
              {run.status === 'running' ? (
                <span role="img" aria-label={t.running} className="block size-7 animate-pulse-soft rounded-full border-2 border-ember" />
              ) : (
                <span role="img" aria-label={run.status === 'ok' ? t.done : t.failed} className="flex size-7 items-center justify-center rounded-full bg-line">
                  {run.status === 'ok' ? <Check /> : <Cross />}
                </span>
              )}
              <div className="flex min-w-0 flex-col gap-1.5">
                <div className="flex flex-wrap items-baseline gap-2.5">
                  <code className="font-mono text-[13.5px] text-link">{run.name}</code>
                  <span className="text-[13px] text-muted">{sourceOf(run.name)}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {argChips(run.input).map((chip) => (
                    <span key={chip} className="break-all rounded-md bg-raised px-2 py-0.5 font-mono text-xs text-soft">
                      {chip}
                    </span>
                  ))}
                </div>
                <div className="text-[13.5px] text-mist">{resultLine(run, t)}</div>
              </div>
              <span className="whitespace-nowrap font-mono text-[12.5px] text-muted">{run.ms === undefined ? '' : seconds(run.ms, lang)}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
