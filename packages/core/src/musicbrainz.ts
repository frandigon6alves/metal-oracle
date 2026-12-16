import { z } from 'zod';
import { createHttpClient, type FetchLike, type HttpClientOptions } from './http.ts';

const Tag = z.object({ name: z.string(), count: z.number().optional() });
const LifeSpan = z.object({ begin: z.string().nullish(), end: z.string().nullish(), ended: z.boolean().nullish() });
const Area = z.object({ name: z.string() }).nullish();

const RawArtist = z.object({
  id: z.string(),
  name: z.string(),
  type: z.string().nullish(),
  country: z.string().nullish(),
  area: Area,
  'begin-area': Area,
  'life-span': LifeSpan.nullish(),
  disambiguation: z.string().nullish(),
  tags: z.array(Tag).nullish(),
  genres: z.array(Tag).nullish(),
  relations: z
    .array(z.object({ type: z.string(), url: z.object({ resource: z.string() }).nullish() }))
    .nullish(),
});

const SearchResponse = z.object({ count: z.number(), offset: z.number(), artists: z.array(RawArtist) });

export interface Artist {
  mbid: string;
  name: string;
  type: string | null;
  country: string | null;
  /** Where the artist is based (often just the country). */
  area: string | null;
  /** Where the band was formed or the artist was born, often a city. */
  formedIn: string | null;
  formed: string | null;
  disbanded: string | null;
  disambiguation: string | null;
  /** Genres and community tags, most voted first. */
  tags: string[];
  source: string;
}

export interface ArtistDetail extends Artist {
  links: { type: string; url: string }[];
}

export interface ArtistSearch {
  /** Tag or genre, e.g. "doom metal" or "female vocals". All words must match. */
  tags?: string[] | undefined;
  /** ISO 3166-1 alpha-2, e.g. "BR". */
  country?: string | undefined;
  formedFrom?: number | undefined;
  formedTo?: number | undefined;
  name?: string | undefined;
  limit?: number | undefined;
  offset?: number | undefined;
}

export function createMusicBrainz({
  contact,
  fetch,
  http: overrides,
}: {
  contact: string;
  fetch?: FetchLike;
  /** Test hooks: fake clock, sleep, retries. */
  http?: Partial<HttpClientOptions>;
}) {
  if (!contact) throw new Error('MusicBrainz requires a contact (URL or e-mail) in the User-Agent');
  const http = createHttpClient({
    source: 'musicbrainz',
    baseUrl: 'https://musicbrainz.org/ws/2/',
    headers: { 'User-Agent': `metal-oracle/0.1.0 ( ${contact} )`, Accept: 'application/json' },
    minIntervalMs: 1100,
    // "Server busy" (503) is common at peak hours and clears within seconds: wait up to ~15 s.
    retries: 4,
    backoffMs: 1000,
    ...(fetch ? { fetch } : {}),
    ...overrides,
  });

  async function searchArtists(s: ArtistSearch): Promise<{ total: number; artists: Artist[] }> {
    const query = buildArtistQuery(s);
    if (!query) throw new Error('search_artists needs at least one filter');
    const res = await http.getJson(
      'artist',
      { query, fmt: 'json', limit: Math.min(s.limit ?? 25, 100), offset: s.offset ?? 0 },
      SearchResponse,
    );
    return { total: res?.count ?? 0, artists: (res?.artists ?? []).map(toArtist) };
  }

  async function getArtist(mbid: string): Promise<ArtistDetail> {
    const raw = await http.getJson(`artist/${encodeURIComponent(mbid)}`, { inc: 'tags genres url-rels', fmt: 'json' }, RawArtist, {
      notFoundAsNull: true,
    });
    // Models guess ids for famous bands; the error says how to get a real one.
    if (!raw) throw new Error(`No artist has the id ${mbid}. Ids come from search_artists: search by name first, never guess an id.`);
    return {
      ...toArtist(raw),
      links: (raw.relations ?? []).flatMap((r) => (r.url ? [{ type: r.type, url: r.url.resource }] : [])),
    };
  }

  return { searchArtists, getArtist };
}

/** Lucene query for the MusicBrainz artist index. */
export function buildArtistQuery(s: ArtistSearch): string {
  const parts: string[] = [];
  for (const t of s.tags ?? []) if (t.trim()) parts.push(`tag:${quote(t.trim().toLowerCase())}`);
  if (s.country) parts.push(`country:${s.country.trim().toUpperCase()}`);
  if (s.formedFrom !== undefined || s.formedTo !== undefined) {
    parts.push(`begin:[${s.formedFrom ?? '*'} TO ${s.formedTo !== undefined ? `${s.formedTo}-12-31` : '*'}]`);
  }
  if (s.name?.trim()) parts.push(`artist:${quote(s.name.trim())}`);
  return parts.join(' AND ');
}

function quote(v: string): string {
  return `"${v.replace(/(["\\])/g, '\\$1')}"`;
}

function toArtist(a: z.infer<typeof RawArtist>): Artist {
  const votes = new Map<string, number>();
  for (const t of [...(a.genres ?? []), ...(a.tags ?? [])]) votes.set(t.name, Math.max(votes.get(t.name) ?? 0, t.count ?? 0));
  return {
    mbid: a.id,
    name: a.name,
    type: a.type ?? null,
    country: a.country ?? null,
    area: a.area?.name ?? null,
    formedIn: a['begin-area']?.name ?? null,
    formed: a['life-span']?.begin ?? null,
    disbanded: a['life-span']?.ended ? (a['life-span']?.end ?? 'yes') : null,
    disambiguation: a.disambiguation || null,
    tags: [...votes.entries()].sort((x, y) => y[1] - x[1]).map(([name]) => name),
    source: `https://musicbrainz.org/artist/${a.id}`,
  };
}

export type MusicBrainz = ReturnType<typeof createMusicBrainz>;
