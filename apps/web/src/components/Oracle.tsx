'use client';

import Link from 'next/link';
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import type { AgentMessage } from '@metal-oracle/agent';
import { emptyConversation, reduce, type Conversation, type ServerEvent } from '@/lib/conversation.ts';
import { concertsOf, setlistsOf } from '@/lib/derive.ts';
import { dictionaries, LANGS, type Lang } from '@/lib/i18n.ts';
import { readSse } from '@/lib/sse.ts';
import { Composer } from './Composer.tsx';
import { ConcertMap, dateParts, SetlistPanel } from './Evidence.tsx';
import { Logo, Plus } from './icons.tsx';
import { TurnView } from './TurnView.tsx';
import { btn, display } from './ui.ts';

const STORAGE_KEY = 'metal-oracle:conversation';

export function Oracle({ lang }: { lang: Lang }) {
  const t = dictionaries[lang];
  const [state, dispatch] = useReducer(reduce, emptyConversation);
  const [picked, setPicked] = useState<{ turnId: string; concertId: string } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const lastTurnRef = useRef<HTMLDivElement>(null);
  const restored = useRef(false);

  const last = state.turns.at(-1);
  const busy = last?.status === 'streaming';

  // The conversation survives a language switch or a reload within the tab.
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(STORAGE_KEY);
      if (saved) dispatch({ type: 'restore', state: JSON.parse(saved) as Conversation });
    } catch {
      sessionStorage.removeItem(STORAGE_KEY);
    }
    restored.current = true;
    return () => abortRef.current?.abort();
  }, []);

  useEffect(() => {
    if (!restored.current || busy) return;
    try {
      if (state.turns.length) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      else sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // Storage full or disabled: the conversation just won't survive a reload.
    }
  }, [state, busy]);

  useEffect(() => {
    if (!busy) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    lastTurnRef.current?.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
  }, [state.turns.length, busy]);

  const run = useCallback(async (id: string, question: string, history: AgentMessage[]) => {
    const ac = new AbortController();
    abortRef.current = ac;
    try {
      const res = await fetch('/api/ask', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ question, history }),
        signal: ac.signal,
      });
      if (!res.ok || !res.body) {
        dispatch({ type: 'failed', id, message: `HTTP ${res.status}` });
        return;
      }
      for await (const event of readSse(res.body)) dispatch({ type: 'event', id, event: event as ServerEvent });
      // A stream that ends without `done` or `error` was cut.
      dispatch({ type: 'failed', id, message: 'connection closed' });
    } catch (e) {
      if (ac.signal.aborted) dispatch({ type: 'stopped', id });
      else dispatch({ type: 'failed', id, message: e instanceof Error ? e.message : String(e) });
    }
  }, []);

  function ask(question: string) {
    if (busy) return;
    const id = crypto.randomUUID();
    dispatch({ type: 'ask', id, question });
    setPicked(null);
    void run(id, question, state.history);
  }

  function retry() {
    if (busy || !last) return;
    const id = crypto.randomUUID();
    dispatch({ type: 'retry', id });
    setPicked(null);
    void run(id, last.question, last.historyBefore);
  }

  function reset() {
    abortRef.current?.abort();
    dispatch({ type: 'reset' });
    setPicked(null);
  }

  // The side panel follows the concert picked, or else the latest answer with concerts.
  const focus =
    (picked && state.turns.find((x) => x.id === picked.turnId)) ||
    state.turns.findLast((x) => x.status === 'done' && concertsOf(x).length > 0);
  const focusConcerts = focus ? concertsOf(focus) : [];
  const focusSetlists = focus ? setlistsOf(focus) : new Map();
  const focusConcertId =
    (picked?.turnId === focus?.id ? picked?.concertId : undefined) ??
    focusConcerts.find((c) => focusSetlists.has(c.id))?.id ??
    focusConcerts[0]?.id ??
    null;
  const focusConcert = focusConcerts.find((c) => c.id === focusConcertId);
  const aside = Boolean(focus && focusConcert);
  const pick = (concertId: string) => focus && setPicked({ turnId: focus.id, concertId });

  return (
    <div className="min-h-dvh">
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-[1360px] flex-wrap items-center gap-4 px-4 py-3.5 sm:px-8">
          <Link href={`/${lang}`} onClick={reset} className="flex items-center gap-2.5 text-bone hover:text-bone hover:no-underline">
            <Logo />
            <span className={`${display} text-2xl tracking-[.06em]`}>METAL ORACLE</span>
          </Link>
          <span className="flex-auto" />
          {state.turns.length > 0 && (
            <button type="button" onClick={reset} className={btn}>
              <Plus />
              {t.newQuestion}
            </button>
          )}
          <nav aria-label={t.language} className="flex overflow-hidden rounded-[10px] border border-edge">
            {LANGS.map((l) => (
              <Link
                key={l}
                href={`/${l}`}
                hrefLang={l}
                aria-current={l === lang ? 'page' : undefined}
                onClick={() => abortRef.current?.abort()}
                className={`flex min-h-10 min-w-11 items-center justify-center font-semibold uppercase hover:no-underline ${
                  l === lang ? 'bg-ember text-ink hover:text-ink' : 'bg-panel text-bone hover:bg-hover hover:text-bone'
                }`}
              >
                {l}
              </Link>
            ))}
          </nav>
        </div>
      </header>

      {/*
        Phones read question, answer, map and setlist, then the box for the next question.
        Once a question is asked the side column is kept even while empty, so the answer never
        reflows when the map arrives, and text without a map keeps a readable line length.
      */}
      <main
        className={`mx-auto grid max-w-[1360px] items-start gap-x-8 gap-y-6 px-4 py-8 sm:px-8 ${state.turns.length > 0 ? 'lg:grid-cols-[minmax(0,1fr)_380px]' : ''}`}
      >
        <section className="flex min-w-0 flex-col gap-6">
          {state.turns.length === 0 && (
            <div className="flex flex-col gap-3 pt-6 pb-2">
              <h1 className={`${display} text-5xl leading-none sm:text-6xl`}>{t.heroTitle}</h1>
              <p className="max-w-[620px] text-[17px] text-mist">{t.heroBody}</p>
            </div>
          )}
          {state.turns.map((turn, i) => (
            <div key={turn.id} ref={i === state.turns.length - 1 ? lastTurnRef : undefined} className="scroll-mt-6">
              <TurnView
                turn={turn}
                isLast={i === state.turns.length - 1}
                picked={turn.id === focus?.id ? focusConcertId : null}
                onPick={(turnId, concertId) => setPicked({ turnId, concertId })}
                onStop={() => abortRef.current?.abort()}
                onRetry={retry}
                t={t}
                lang={lang}
              />
            </div>
          ))}
        </section>

        {aside && focusConcert && (
          <aside className="flex min-w-0 flex-col gap-5 lg:sticky lg:top-6 lg:col-start-2 lg:row-span-2 lg:row-start-1">
            <ConcertMap concerts={focusConcerts} picked={focusConcertId} onPick={pick} t={t} />
            <SetlistPanel
              concert={focusConcert}
              setlist={focusSetlists.get(focusConcert.id)}
              t={t}
              lang={lang}
              onAskSongs={
                busy
                  ? null
                  : () =>
                      ask(
                        t.askSongsQuestion(
                          focusConcert.artist,
                          focusConcert.venue ?? focusConcert.city ?? '',
                          dateParts(focusConcert.date, lang).long,
                        ),
                      )
              }
            />
          </aside>
        )}

        <div className="min-w-0 lg:col-start-1">
          <Composer busy={busy} showSuggestions={state.turns.length === 0} onAsk={ask} t={t} />
        </div>
      </main>

      <p aria-live="polite" className="sr-only">
        {last?.status === 'streaming' ? (last.tools.findLast((r) => r.status === 'running')?.name ?? t.thinking) : last ? t.done : ''}
      </p>
    </div>
  );
}
