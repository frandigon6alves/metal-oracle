/**
 * Turns tool results into what the page shows. Cards, concerts, map and setlist are built only from
 * these results, never from the model's text, so nothing on screen can be invented by the model.
 */
import type { Dict } from './i18n.ts';
import type { ToolRun, Turn } from './conversation.ts';

export interface BandCard {
  mbid: string;
  name: string;
  country: string | null;
  area: string | null;
  formed: string | null;
  tags: string[];
  source: string;
  links: { type: string; url: string }[];
}

export interface Concert {
  id: string;
  date: string;
  artist: string;
  venue: string | null;
  city: string | null;
  country: string | null;
  tour: string | null;
  songCount: number;
  coords: { lat: number; lng: number } | null;
  source: string;
}

export interface Song {
  name: string;
  encore: boolean;
  coverOf: string | null;
  tape: boolean;
}

export interface FullSetlist extends Concert {
  songs: Song[];
}

const MAX_BANDS = 8;
const MAX_CONCERTS = 12;

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const str = (x: unknown): string | null => (typeof x === 'string' ? x : null);
const num = (x: unknown): number => (typeof x === 'number' && Number.isFinite(x) ? x : 0);
const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);

function okResults(turn: Turn, name: string): Obj[] {
  return turn.tools.filter((r) => r.name === name && r.status === 'ok' && isObj(r.result) && !('error' in r.result)).map((r) => r.result as Obj);
}

function toBand(a: Obj): BandCard | null {
  const mbid = str(a.mbid);
  const name = str(a.name);
  if (!mbid || !name) return null;
  return {
    mbid,
    name,
    country: str(a.country),
    // The city a band formed in says more than the country it is based in.
    area: str(a.formedIn) ?? str(a.area),
    formed: str(a.formed),
    tags: arr(a.tags).filter((t): t is string => typeof t === 'string'),
    source: str(a.source) ?? `https://musicbrainz.org/artist/${mbid}`,
    links: arr(a.links).filter(isObj).flatMap((l) => (str(l.type) && str(l.url) ? [{ type: l.type as string, url: l.url as string }] : [])),
  };
}

function toConcert(c: Obj): Concert | null {
  const id = str(c.id);
  const date = str(c.date);
  if (!id || !date) return null;
  const artist = isObj(c.artist) ? str(c.artist.name) : str(c.artist);
  const coords = isObj(c.coords) ? { lat: num(c.coords.lat), lng: num(c.coords.lng) } : null;
  const songs = Array.isArray(c.songs) ? c.songs.filter(isObj) : null;
  return {
    id,
    date,
    artist: artist ?? '',
    venue: str(c.venue),
    city: str(c.city),
    country: str(c.country),
    tour: str(c.tour),
    songCount: songs ? songs.filter((s) => s.tape !== true).length : num(c.songCount),
    coords,
    source: str(c.source) ?? '',
  };
}

/** Bands the agent looked up. When the answer names some of them, only those. */
export function bandsOf(turn: Turn): BandCard[] {
  const byId = new Map<string, BandCard>();
  for (const r of okResults(turn, 'search_artists')) {
    for (const a of arr(r.artists).filter(isObj)) {
      const b = toBand(a);
      if (b && !byId.has(b.mbid)) byId.set(b.mbid, b);
    }
  }
  for (const r of okResults(turn, 'get_artist')) {
    const b = toBand(r);
    if (b) byId.set(b.mbid, { ...byId.get(b.mbid), ...b, tags: b.tags.length ? b.tags : (byId.get(b.mbid)?.tags ?? []) });
  }
  const all = [...byId.values()];
  const answer = turn.text.toLowerCase();
  const named = all.filter((b) => answer.includes(b.name.toLowerCase()));
  return (named.length ? named : all).slice(0, MAX_BANDS);
}

/** Concerts the agent found, in the order it found them, plus any it opened. */
export function concertsOf(turn: Turn): Concert[] {
  const byId = new Map<string, Concert>();
  for (const r of okResults(turn, 'search_setlists')) {
    for (const c of arr(r.concerts).filter(isObj)) {
      const x = toConcert(c);
      if (x && !byId.has(x.id)) byId.set(x.id, x);
    }
  }
  for (const s of setlistsOf(turn).values()) if (!byId.has(s.id)) byId.set(s.id, s);
  return [...byId.values()].slice(0, MAX_CONCERTS);
}

/** Full setlists the agent opened, by concert id. */
export function setlistsOf(turn: Turn): Map<string, FullSetlist> {
  const out = new Map<string, FullSetlist>();
  for (const r of okResults(turn, 'get_setlist')) {
    const c = toConcert(r);
    if (!c) continue;
    const songs = arr(r.songs)
      .filter(isObj)
      .map((s) => ({ name: str(s.name) ?? '', encore: s.encore === true, coverOf: str(s.coverOf), tape: s.tape === true }));
    out.set(c.id, { ...c, songs });
  }
  return out;
}

/** The coverage warning matters whenever bands were searched by tag. */
export function searchedByTag(turn: Turn): boolean {
  return turn.tools.some((r) => r.name === 'search_artists' && isObj(r.input) && arr(r.input.tags).length > 0);
}

const SOURCES: Record<string, string> = {
  search_artists: 'MusicBrainz',
  get_artist: 'MusicBrainz',
  search_setlists: 'setlist.fm',
  get_setlist: 'setlist.fm',
};

export function sourceOf(tool: string): string {
  return SOURCES[tool] ?? '';
}

/** Tool input as short `key: value` chips. */
export function argChips(input: unknown): string[] {
  if (!isObj(input)) return [];
  return Object.entries(input)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : String(v)}`);
}

/** One line saying what a lookup returned. */
export function resultLine(run: ToolRun, t: Dict): string {
  if (run.status === 'running') return t.running;
  const r = run.result;
  if (run.status === 'error' || !isObj(r) || 'error' in r) {
    const message = isObj(r) ? str(r.error) : null;
    return message ? `${t.failed}: ${message}` : t.failed;
  }
  switch (run.name) {
    case 'search_artists':
      return t.artists(arr(r.artists).length, num(r.total));
    case 'search_setlists': {
      const shown = arr(r.concerts).length;
      if (shown === 0) return t.noConcerts;
      return t.concerts(shown, 'totalBeforeRegionFilter' in r ? shown : num(r.total));
    }
    case 'get_setlist':
      return t.songs(arr(r.songs).filter((s) => isObj(s) && s.tape !== true).length);
    case 'get_artist':
      return str(r.name) ?? t.done;
    default:
      return t.done;
  }
}

export interface MapCluster {
  /** The concert a click on the pin picks: the first one in the list. */
  first: Concert;
  ids: string[];
  /** The city that appears most in the cluster. */
  city: string;
  count: number;
  coords: { lat: number; lng: number };
}

/**
 * Groups concerts closer than `km` (a city and its suburbs share one pin), so labels don't pile up.
 * Greedy, in list order: good enough for the dozen concerts one answer shows.
 */
export function clusterConcerts(concerts: Concert[], km = 30): MapCluster[] {
  const groups: Concert[][] = [];
  for (const c of concerts) {
    if (!c.coords) continue;
    const near = groups.find((g) => distanceKm(g[0]!.coords!, c.coords!) <= km);
    if (near) near.push(c);
    else groups.push([c]);
  }
  return groups.map((g) => {
    const counts = new Map<string, number>();
    for (const c of g) if (c.city) counts.set(c.city, (counts.get(c.city) ?? 0) + 1);
    const city = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
    return { first: g[0]!, ids: g.map((c) => c.id), city, count: g.length, coords: g[0]!.coords! };
  });
}

function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  const y = (b.lat - a.lat) * rad;
  return Math.sqrt(x * x + y * y) * 6371;
}

/** Places concerts on a box that fits them all, in percent of the box. Equirectangular, padded. */
export function project(points: { lat: number; lng: number }[], pad = 0.14): { x: number; y: number }[] {
  if (points.length === 0) return [];
  const lngs = points.map((p) => p.lng);
  const lats = points.map((p) => p.lat);
  let [minX, maxX] = [Math.min(...lngs), Math.max(...lngs)];
  let [minY, maxY] = [Math.min(...lats), Math.max(...lats)];
  // A single city, or several close together, still gets some room around it.
  const span = Math.max(maxX - minX, (maxY - minY) * 1.6, 8);
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  minX = cx - span / 2;
  maxX = cx + span / 2;
  minY = cy - span / 3.2;
  maxY = cy + span / 3.2;
  const inner = 1 - 2 * pad;
  return points.map((p) => ({
    x: Math.round((pad + ((p.lng - minX) / (maxX - minX)) * inner) * 1000) / 10,
    y: Math.round((pad + ((maxY - p.lat) / (maxY - minY)) * inner) * 1000) / 10,
  }));
}
