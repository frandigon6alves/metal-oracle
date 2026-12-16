'use client';

import { useState, type FormEvent, type KeyboardEvent } from 'react';
import type { Dict } from '@/lib/i18n.ts';
import { Arrow } from './icons.tsx';

export function Composer({ busy, showSuggestions, onAsk, t }: { busy: boolean; showSuggestions: boolean; onAsk: (q: string) => void; t: Dict }) {
  const [value, setValue] = useState('');
  const question = value.trim();
  const canSend = !busy && question.length >= 2;

  function submit(e?: FormEvent) {
    e?.preventDefault();
    if (!canSend) return;
    onAsk(question);
    setValue('');
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-[16px] border border-edge bg-panel p-3.5 focus-within:border-ember">
      <label htmlFor="question" className="sr-only">
        {t.askLabel}
      </label>
      <textarea
        id="question"
        rows={2}
        maxLength={500}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder={t.placeholder}
        className="resize-none bg-transparent text-[15.5px] text-bone placeholder:text-muted focus-visible:outline-none"
      />
      <div className="flex flex-wrap items-center gap-2">
        {showSuggestions &&
          t.suggestions.map((s) => (
            <button
              key={s}
              type="button"
              disabled={busy}
              onClick={() => onAsk(s)}
              className="min-h-9 cursor-pointer rounded-full border border-edge bg-raised px-3 text-left text-[13.5px] text-soft hover:bg-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              {s}
            </button>
          ))}
        <span className="flex-auto" />
        <button
          type="submit"
          aria-label={t.send}
          disabled={!canSend}
          className="flex size-11 cursor-pointer items-center justify-center rounded-xl bg-ember text-ink disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Arrow />
        </button>
      </div>
    </form>
  );
}
