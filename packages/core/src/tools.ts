import { z } from 'zod';
import type { MusicBrainz } from './musicbrainz.ts';
import type { Region } from './regions.ts';
import type { Setlist, SetlistFm } from './setlistfm.ts';

export interface ToolContext {
  musicbrainz: MusicBrainz;
  setlistfm: SetlistFm;
}

export interface Tool<S extends z.ZodType = z.ZodType> {
  name: string;
  description: string;
  input: S;
  run: (input: z.infer<S>, ctx: ToolContext) => Promise<unknown>;
}

function tool<S extends z.ZodType>(t: Tool<S>): Tool<S> {
  return t;
}

const REGIONS = ['Europe', 'South America', 'North America', 'Other'] as const satisfies readonly Region[];
/** Pages fetched at most when a region filter is applied on our side. */
const MAX_PAGES_FOR_REGION = 3;
/** An empty result names its filters, so the model can drop one the user never asked for and retry. */
function noMatch(search: Record<string, unknown>): string {
  const filters = Object.entries(search)
    .filter(([k, v]) => k !== 'page' && v !== undefined)
    .map(([k, v]) => `${k}=${String(v)}`)
    .join(', ');
  return `No concerts match all of: ${filters}. If the user did not ask for one of these filters, search again without it.`;
}

/** Put in every concert list: small models otherwise invent the songs instead of fetching them. */
const SONGS_NOT_INCLUDED = 'Song names are not in this list. Call get_setlist with a concert id to get them.';
const LINKS_NOT_INCLUDED = 'Official sites, Bandcamp and social links are not in this list. Call get_artist with an mbid to get them.';
/** Below this many matches, a search by tag is probably missing bands that were never tagged. */
const FEW_TAGGED = 20;
const thinTags = (n: number) =>
  `Only ${n} artist(s) carry all these tags. Community tags are sparse and many bands have none: tell the user this list is likely incomplete.`;

export const searchArtists = tool({
  name: 'search_artists',
  description:
    'Find bands and artists in MusicBrainz by genre or community tag (e.g. "doom metal", "female vocals"), ' +
    'country of origin and formation year. Every tag must match. Returns at most `limit` artists, most relevant first. ' +
    'To look up a band the user names, pass only `name`.',
  input: z.object({
    tags: z.array(z.string().min(2)).max(4).optional().describe('Genres or tags, lower case, e.g. ["doom metal", "female vocals"]'),
    country: z.string().length(2).optional().describe('Country of origin, ISO 3166-1 alpha-2, e.g. "BR"'),
    formedFrom: z.number().int().min(1950).max(2100).optional().describe('Formed in or after this year'),
    formedTo: z.number().int().min(1950).max(2100).optional().describe('Formed in or before this year'),
    name: z.string().optional().describe('Band name, when looking for a specific band'),
    limit: z.number().int().min(1).max(50).default(15),
  }),
  async run(input, { musicbrainz }) {
    const { total, artists } = await musicbrainz.searchArtists(input);
    const notes = [LINKS_NOT_INCLUDED, ...(input.tags?.length && total < FEW_TAGGED ? [thinTags(total)] : [])];
    return {
      total,
      note: notes.join(' '),
      artists: artists.map((a) => ({
        mbid: a.mbid,
        name: a.name,
        country: a.country,
        area: a.area,
        formedIn: a.formedIn,
        formed: a.formed,
        disbanded: a.disbanded,
        tags: a.tags.slice(0, 6),
        source: a.source,
      })),
    };
  },
});

export const getArtist = tool({
  name: 'get_artist',
  description:
    'Details of one artist by MusicBrainz id (the mbid from a search_artists result): area, formation, all tags and links (Bandcamp, official site, socials).',
  input: z.object({ mbid: z.uuid() }),
  async run({ mbid }, { musicbrainz }) {
    return musicbrainz.getArtist(mbid);
  },
});

export const searchSetlists = tool({
  name: 'search_setlists',
  description:
    'Find past concerts in setlist.fm by artist (MusicBrainz id or name), country, city, venue, tour, year or date. ' +
    'Results come newest first, so for the latest show leave out year and date. ' +
    'Optional `region` keeps only shows in that region. Returns concerts without songs; use get_setlist for the songs.',
  input: z.object({
    artistMbid: z.uuid().optional(),
    artistName: z.string().optional(),
    countryCode: z.string().length(2).optional(),
    cityName: z.string().optional(),
    venueName: z.string().optional(),
    tourName: z.string().optional(),
    year: z.number().int().min(1950).max(2100).optional(),
    date: z.iso.date().optional().describe('YYYY-MM-DD'),
    region: z.enum(REGIONS).optional(),
    page: z.number().int().min(1).default(1),
  }),
  async run({ region, ...search }, { setlistfm }) {
    if (!region) {
      const res = await setlistfm.searchSetlists(search);
      if (res.total === 0) return { total: 0, concerts: [], note: noMatch(search) };
      return { total: res.total, page: res.page, pages: res.pages, note: SONGS_NOT_INCLUDED, concerts: res.setlists.map(summary) };
    }
    const concerts: Setlist[] = [];
    let last = search.page;
    let pages = 0;
    let total = 0;
    for (let page = search.page; page < search.page + MAX_PAGES_FOR_REGION; page++) {
      const res = await setlistfm.searchSetlists({ ...search, page });
      last = page;
      pages = res.pages;
      total = res.total;
      concerts.push(...res.setlists.filter((s) => s.region === region));
      if (page >= res.pages) break;
    }
    return {
      totalBeforeRegionFilter: total,
      region,
      scannedPages: `${search.page}-${last} of ${pages}`,
      note: SONGS_NOT_INCLUDED,
      concerts: concerts.map(summary),
    };
  },
});

export const getSetlist = tool({
  name: 'get_setlist',
  description: 'One concert from setlist.fm with the songs played, in order, marking encores, covers and tape intros.',
  input: z.object({ id: z.string().min(4) }),
  async run({ id }, { setlistfm }) {
    return (await setlistfm.getSetlist(id)) ?? { error: `setlist ${id} not found` };
  },
});

function summary(s: Setlist) {
  return {
    id: s.id,
    date: s.date,
    artist: s.artist.name,
    venue: s.venue,
    city: s.city,
    country: s.country,
    countryCode: s.countryCode,
    coords: s.coords,
    region: s.region,
    tour: s.tour,
    songCount: s.songs.filter((x) => !x.tape).length,
    source: s.source,
  };
}

export const tools = [searchArtists, getArtist, searchSetlists, getSetlist] as const;

/** Tool name → JSON Schema of its input, for LLM APIs and MCP. */
export function toolSchemas() {
  return tools.map((t) => ({
    name: t.name,
    description: t.description,
    inputSchema: z.toJSONSchema(t.input, { io: 'input' }),
  }));
}

/** Validates the model's input, runs the tool and never throws: errors come back as data the model can read. */
export async function runTool(name: string, rawInput: unknown, ctx: ToolContext): Promise<{ ok: boolean; result: unknown }> {
  const t = tools.find((x) => x.name === name) as Tool | undefined;
  if (!t) return { ok: false, result: { error: `unknown tool ${name}` } };
  const parsed = t.input.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, result: { error: 'invalid input', issues: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) } };
  }
  try {
    return { ok: true, result: await t.run(parsed.data, ctx) };
  } catch (e) {
    return { ok: false, result: { error: e instanceof Error ? e.message : String(e) } };
  }
}
