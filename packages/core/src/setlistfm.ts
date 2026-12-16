import { z } from 'zod';
import { createHttpClient, type FetchLike, type HttpClientOptions } from './http.ts';
import { regionOf, type Region } from './regions.ts';

const RawSong = z.object({
  name: z.string(),
  info: z.string().nullish(),
  tape: z.boolean().nullish(),
  cover: z.object({ name: z.string() }).nullish(),
});

const RawSetlist = z.object({
  id: z.string(),
  eventDate: z.string(),
  url: z.string(),
  info: z.string().nullish(),
  artist: z.object({ mbid: z.string().nullish(), name: z.string() }),
  venue: z.object({
    name: z.string().nullish(),
    city: z
      .object({
        name: z.string(),
        state: z.string().nullish(),
        coords: z.object({ lat: z.number(), long: z.number() }).nullish(),
        country: z.object({ code: z.string(), name: z.string() }),
      })
      .nullish(),
  }),
  tour: z.object({ name: z.string() }).nullish(),
  sets: z
    .object({
      set: z.array(z.object({ name: z.string().nullish(), encore: z.number().nullish(), song: z.array(RawSong).nullish() })),
    })
    .nullish(),
});

const SearchResponse = z.object({
  total: z.number(),
  page: z.number(),
  itemsPerPage: z.number(),
  setlist: z.array(RawSetlist),
});

export interface Song {
  name: string;
  encore: boolean;
  /** Original artist when the song is a cover. */
  coverOf: string | null;
  /** Played from tape (intro, outro). */
  tape: boolean;
}

export interface Setlist {
  id: string;
  /** ISO date, YYYY-MM-DD. */
  date: string;
  artist: { mbid: string | null; name: string };
  venue: string | null;
  city: string | null;
  country: string | null;
  countryCode: string | null;
  region: Region;
  coords: { lat: number; lng: number } | null;
  tour: string | null;
  songs: Song[];
  source: string;
}

export interface SetlistSearch {
  artistMbid?: string | undefined;
  artistName?: string | undefined;
  countryCode?: string | undefined;
  cityName?: string | undefined;
  venueName?: string | undefined;
  tourName?: string | undefined;
  year?: number | undefined;
  /** ISO date, YYYY-MM-DD. */
  date?: string | undefined;
  page?: number | undefined;
}

export interface SetlistPage {
  total: number;
  page: number;
  pages: number;
  setlists: Setlist[];
}

export function createSetlistFm({
  apiKey,
  fetch,
  http: overrides,
}: {
  apiKey: string;
  fetch?: FetchLike;
  /** Test hooks: fake clock, sleep, retries. */
  http?: Partial<HttpClientOptions>;
}) {
  if (!apiKey) throw new Error(MISSING_KEY);
  const http = createHttpClient({
    source: 'setlist.fm',
    baseUrl: 'https://api.setlist.fm/rest/1.0/',
    headers: { 'x-api-key': apiKey, Accept: 'application/json', 'Accept-Language': 'en' },
    minIntervalMs: 550,
    ...(fetch ? { fetch } : {}),
    ...overrides,
  });

  async function searchSetlists(s: SetlistSearch): Promise<SetlistPage> {
    const params = {
      artistMbid: s.artistMbid,
      artistName: s.artistName,
      countryCode: s.countryCode?.toUpperCase(),
      cityName: s.cityName,
      venueName: s.venueName,
      tourName: s.tourName,
      year: s.year,
      date: s.date ? toApiDate(s.date) : undefined,
      p: s.page ?? 1,
    };
    if (!Object.entries(params).some(([k, v]) => k !== 'p' && v !== undefined)) {
      throw new Error('search_setlists needs at least one filter');
    }
    // setlist.fm answers 404 when nothing matches
    const res = await http.getJson('search/setlists', params, SearchResponse, { notFoundAsNull: true });
    return toPage(res, s.page ?? 1);
  }

  async function getSetlist(id: string): Promise<Setlist | null> {
    const raw = await http.getJson(`setlist/${encodeURIComponent(id)}`, {}, RawSetlist, { notFoundAsNull: true });
    return raw ? toSetlist(raw) : null;
  }

  return { searchSetlists, getSetlist };
}

/** setlist.fm dates are dd-MM-yyyy. */
export function fromApiDate(d: string): string {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(d);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : d;
}

export function toApiDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) throw new Error(`date must be YYYY-MM-DD, got ${iso}`);
  return `${m[3]}-${m[2]}-${m[1]}`;
}

function toPage(res: z.infer<typeof SearchResponse> | null, page: number): SetlistPage {
  if (!res) return { total: 0, page, pages: 0, setlists: [] };
  return {
    total: res.total,
    page: res.page,
    pages: Math.ceil(res.total / Math.max(res.itemsPerPage, 1)),
    setlists: res.setlist.map(toSetlist),
  };
}

function toSetlist(s: z.infer<typeof RawSetlist>): Setlist {
  const city = s.venue.city;
  return {
    id: s.id,
    date: fromApiDate(s.eventDate),
    artist: { mbid: s.artist.mbid ?? null, name: s.artist.name },
    venue: s.venue.name ?? null,
    city: city?.name ?? null,
    country: city?.country.name ?? null,
    countryCode: city?.country.code ?? null,
    region: regionOf(city?.country.code),
    coords: city?.coords ? { lat: city.coords.lat, lng: city.coords.long } : null,
    tour: s.tour?.name ?? null,
    songs: (s.sets?.set ?? []).flatMap((set) =>
      (set.song ?? []).map((song) => ({
        name: song.name,
        encore: Boolean(set.encore),
        coverOf: song.cover?.name ?? null,
        tape: Boolean(song.tape),
      })),
    ),
    source: s.url,
  };
}

export type SetlistFm = ReturnType<typeof createSetlistFm>;

const MISSING_KEY = 'setlist.fm is not configured: set SETLISTFM_API_KEY (free key at https://www.setlist.fm/settings/api)';

/** The setlist.fm client for a key that may be missing: without one, each call fails saying how to get it. */
export function setlistFmOrUnconfigured(apiKey: string | undefined, opts: Omit<Parameters<typeof createSetlistFm>[0], 'apiKey'> = {}): SetlistFm {
  if (apiKey) return createSetlistFm({ apiKey, ...opts });
  const fail = async (): Promise<never> => {
    throw new Error(MISSING_KEY);
  };
  return { searchSetlists: fail, getSetlist: fail };
}
