'use client';

import type { BandCard, Concert, FullSetlist } from '@/lib/derive.ts';
import { clusterConcerts, project } from '@/lib/derive.ts';
import { useState } from 'react';
import type { Dict, Lang } from '@/lib/i18n.ts';
import { btn, card, display } from './ui.ts';

/** Link labels worth showing on a band card, in order of preference. */
const LINK_LABELS: [match: string, label: string][] = [
  ['bandcamp', 'Bandcamp'],
  ['official homepage', 'Website'],
  ['youtube', 'YouTube'],
];

function bandLinks(b: BandCard): { label: string; url: string }[] {
  const out = [{ label: 'MusicBrainz', url: b.source }];
  for (const [match, label] of LINK_LABELS) {
    const link = b.links.find((l) => l.type === match || l.url.includes(match));
    if (link) out.push({ label, url: link.url });
  }
  return out;
}

const regionNames = new Map<Lang, Intl.DisplayNames>();
function countryName(code: string | null, lang: Lang): string | null {
  if (!code) return null;
  if (!regionNames.has(lang)) regionNames.set(lang, new Intl.DisplayNames([lang], { type: 'region' }));
  try {
    return regionNames.get(lang)!.of(code) ?? code;
  } catch {
    return code;
  }
}

export function BandCards({ bands, t, lang }: { bands: BandCard[]; t: Dict; lang: Lang }) {
  if (bands.length === 0) return null;
  return (
    <section aria-label={t.bandsTitle} className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
      {bands.map((b) => {
        const place = [b.area, countryName(b.country, lang)].filter((x, i, a) => x && a.indexOf(x) === i).join(', ');
        const meta = [place, b.formed ? `${t.formed} ${b.formed.slice(0, 4)}` : null].filter(Boolean).join(' · ');
        return (
          <article key={b.mbid} className={`${card} flex min-w-0 animate-rise flex-col gap-3 p-[18px]`}>
            <div className="min-w-0">
              <h3 className={`${display} text-[28px] leading-[1.05] tracking-[.02em] break-words`}>{b.name}</h3>
              {meta && <p className="mt-1 text-[13.5px] text-muted">{meta}</p>}
            </div>
            {b.tags.length > 0 && (
              <ul className="flex flex-wrap gap-1.5" aria-label="Tags">
                {b.tags.slice(0, 5).map((tag) => (
                  <li key={tag} className="rounded-full border border-edge px-2.5 py-0.5 text-[12.5px] text-soft">
                    {tag}
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap gap-4 text-[13.5px]">
              {bandLinks(b).map((l) => (
                <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer">
                  {l.label} ↗
                </a>
              ))}
            </div>
          </article>
        );
      })}
    </section>
  );
}

const COLLAPSED = 5;

export function dateParts(iso: string, lang: Lang) {
  const d = new Date(`${iso}T12:00:00Z`);
  const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(lang, { timeZone: 'UTC', ...o }).format(d);
  return {
    day: fmt({ day: '2-digit' }),
    month: fmt({ month: 'short' }).replace('.', '').toUpperCase(),
    year: fmt({ year: 'numeric' }),
    long: fmt({ day: 'numeric', month: 'long', year: 'numeric' }),
  };
}

export function ConcertList({
  concerts,
  picked,
  onPick,
  setlists,
  t,
  lang,
}: {
  concerts: Concert[];
  picked: string | null;
  onPick: (id: string) => void;
  setlists: Map<string, FullSetlist>;
  t: Dict;
  lang: Lang;
}) {
  const [all, setAll] = useState(false);
  if (concerts.length === 0) return null;
  // The picked concert stays visible even when the list is short.
  const pickedIndex = concerts.findIndex((c) => c.id === picked);
  const limit = Math.max(COLLAPSED, pickedIndex + 1);
  const shown = all ? concerts : concerts.slice(0, limit);
  return (
    <section className="flex flex-col gap-3">
      <h2 className={`${display} mt-2 text-[26px]`}>{t.concertsTitle}</h2>
      <ul className="overflow-hidden rounded-[14px] border border-line">
        {shown.map((c, i) => {
          const d = dateParts(c.date, lang);
          const selected = c.id === picked;
          const count = setlists.get(c.id)?.songs.filter((s) => !s.tape).length ?? c.songCount;
          return (
            <li key={c.id} className={i ? 'border-t border-line' : ''}>
              <button
                type="button"
                onClick={() => onPick(c.id)}
                aria-pressed={selected}
                className={`grid min-h-16 w-full cursor-pointer grid-cols-[64px_minmax(0,1fr)_auto] items-center gap-4 px-4 py-3 text-left hover:bg-raised ${selected ? 'bg-picked' : 'bg-panel'}`}
              >
                <span className="flex flex-col items-center leading-none">
                  <span className={`${display} text-[26px] text-ember`}>{d.day}</span>
                  <span className="text-[11.5px] font-semibold tracking-[.08em] text-muted">{d.month}</span>
                  <span className="mt-0.5 font-mono text-[11px] text-muted">{d.year}</span>
                </span>
                <span className="min-w-0">
                  <span className="block font-semibold">{[c.artist, c.city].filter(Boolean).join(' · ')}</span>
                  <span className="block text-[13.5px] text-muted">{[c.venue, c.tour].filter(Boolean).join(' · ')}</span>
                </span>
                <span className="whitespace-nowrap font-mono text-[12.5px] text-muted">{count > 0 ? t.songs(count) : ''}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {concerts.length > limit && (
        <button type="button" onClick={() => setAll(!all)} aria-expanded={all} className={`${btn} self-start`}>
          {all ? t.showFewer : t.showAll(concerts.length)}
        </button>
      )}
    </section>
  );
}

/** Concerts on a dotted map that zooms to fit them. Nearby venues share one pin. */
export function ConcertMap({ concerts, picked, onPick, t }: { concerts: Concert[]; picked: string | null; onPick: (id: string) => void; t: Dict }) {
  const clusters = clusterConcerts(concerts);
  if (clusters.length === 0) return null;
  const points = project(clusters.map((c) => c.coords));
  const countries = new Set(concerts.map((c) => c.country).filter(Boolean)).size;

  return (
    <div className={`${card} overflow-hidden`}>
      <div className="flex items-baseline justify-between gap-3 px-4 py-3.5">
        <h2 className={`${display} text-[22px]`}>{t.mapTitle}</h2>
        <span className="text-[12.5px] text-muted">
          {t.shows(concerts.length)} · {t.countries(countries)}
        </span>
      </div>
      <div
        role="group"
        aria-label={t.mapAlt(clusters.map((c) => c.city).join(', '))}
        className="relative mx-4 mb-4 h-[260px] overflow-hidden rounded-[10px] bg-well bg-[radial-gradient(#2a2a31_1px,transparent_1px)] bg-[length:14px_14px]"
      >
        {clusters.map((c, i) => {
          const p = points[i]!;
          const selected = picked !== null && c.ids.includes(picked);
          // Labels open towards the middle, so they stay inside the map.
          const flip = p.x > 60;
          return (
            <button
              key={c.first.id}
              type="button"
              onClick={() => onPick(c.first.id)}
              aria-pressed={selected}
              style={{ left: `${p.x}%`, top: `${p.y}%` }}
              className={`absolute flex -translate-y-1/2 cursor-pointer items-center gap-1.5 ${flip ? 'translate-x-[calc(-100%+7px)] flex-row-reverse' : '-translate-x-[7px]'} ${selected ? 'z-10' : ''}`}
            >
              <span className={`block flex-none rounded-full bg-ember shadow-[0_0_0_4px_rgba(255,106,26,.22)] ${selected ? 'size-3.5' : 'size-[9px]'}`} />
              <span className={`whitespace-nowrap text-xs font-semibold ${selected ? 'text-bone' : 'text-muted'}`}>
                {c.city}
                {c.count > 1 ? ` · ${t.shows(c.count)}` : ''}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function SetlistPanel({
  concert,
  setlist,
  t,
  lang,
  onAskSongs,
}: {
  concert: Concert;
  setlist: FullSetlist | undefined;
  t: Dict;
  lang: Lang;
  onAskSongs: (() => void) | null;
}) {
  const d = dateParts(concert.date, lang);
  let n = 0;
  return (
    <section className={`${card} flex flex-col gap-3 p-4`} aria-live="polite">
      <div>
        <div className="text-xs font-semibold tracking-[.08em] text-muted uppercase">{t.setlist}</div>
        <h2 className={`${display} mt-0.5 text-[22px] tracking-[.02em]`}>{[concert.artist, concert.venue].filter(Boolean).join(' — ')}</h2>
        <div className="text-[13.5px] text-muted">{[concert.city, d.long].filter(Boolean).join(' · ')}</div>
      </div>
      {setlist ? (
        <ol className="flex flex-col">
          {setlist.songs.map((s, i) => {
            const encoreStart = s.encore && !setlist.songs[i - 1]?.encore;
            if (!s.tape) n += 1;
            return [
              encoreStart && (
                <li key={`e${i}`} aria-hidden="true" className="mt-2.5 mb-1.5 text-[11.5px] font-semibold tracking-[.12em] text-link uppercase">
                  {t.encore}
                </li>
              ),
              <li key={i} className="grid grid-cols-[28px_minmax(0,1fr)] gap-2 border-b border-[#1f1f25] py-1.5">
                <span className="pt-0.5 font-mono text-[12.5px] text-muted">{s.tape ? '—' : n}</span>
                <span className="min-w-0">
                  <span className={s.tape ? 'text-muted' : ''}>{s.name}</span>
                  {(s.tape || s.coverOf) && (
                    <span className="text-[12.5px] text-muted">
                      {' '}
                      ({[s.tape ? t.tape : null, s.coverOf ? t.coverOf(s.coverOf) : null].filter(Boolean).join(', ')})
                    </span>
                  )}
                  {s.encore && <span className="sr-only"> ({t.encore})</span>}
                </span>
              </li>,
            ];
          })}
        </ol>
      ) : (
        <div className="flex flex-col items-start gap-3 text-[13.5px] text-mist">
          <p>{t.setlistMissing}</p>
          {onAskSongs && (
            <button type="button" onClick={onAskSongs} className="min-h-10 cursor-pointer rounded-[10px] border border-ember bg-panel px-3.5 text-bone hover:bg-hover">
              {t.askSongs}
            </button>
          )}
        </div>
      )}
      {concert.source && (
        <a href={concert.source} target="_blank" rel="noopener noreferrer" className="text-[13.5px]">
          {t.viewOn} setlist.fm ↗
        </a>
      )}
    </section>
  );
}
