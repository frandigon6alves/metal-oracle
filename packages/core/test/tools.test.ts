import { describe, expect, it } from 'vitest';
import { createMusicBrainz } from '../src/musicbrainz.ts';
import { createSetlistFm } from '../src/setlistfm.ts';
import { runTool, toolSchemas, type ToolContext } from '../src/tools.ts';
import { fakeClock, fakeFetch, fixture, type Reply } from './helpers.ts';

const MBID = '00000000-0000-4000-8000-000000000001';

function ctx(mbReplies: Reply[] = [], sfmReplies: Reply[] = []) {
  const mb = fakeFetch(mbReplies);
  const sfm = fakeFetch(sfmReplies);
  const c: ToolContext = {
    musicbrainz: createMusicBrainz({ contact: 'https://example.com', fetch: mb.fetch, http: fakeClock().http }),
    setlistfm: createSetlistFm({ apiKey: 'k', fetch: sfm.fetch, http: fakeClock().http }),
  };
  return { ctx: c, mbCalls: mb.calls, sfmCalls: sfm.calls };
}

function page(n: number, pages: number) {
  const base = fixture('setlistfm-search.json') as { total: number; page: number; itemsPerPage: number };
  return { body: { ...base, page: n, total: pages * base.itemsPerPage } };
}

describe('tool schemas', () => {
  it('exposes one JSON schema per tool, with the input fields', () => {
    const schemas = toolSchemas();
    expect(schemas.map((s) => s.name)).toEqual(['search_artists', 'get_artist', 'search_setlists', 'get_setlist']);
    const search = schemas[0]!.inputSchema as { properties: Record<string, unknown> };
    expect(Object.keys(search.properties)).toEqual(expect.arrayContaining(['tags', 'country', 'formedFrom', 'limit']));
  });
});

describe('runTool', () => {
  it('returns validation issues to the model instead of throwing', async () => {
    const { ctx: c, mbCalls } = ctx();
    const r = await runTool('search_artists', { country: 'Brazil' }, c);
    expect(r.ok).toBe(false);
    expect(r.result).toMatchObject({ error: 'invalid input' });
    expect(JSON.stringify(r.result)).toContain('country');
    expect(mbCalls).toHaveLength(0);
  });

  it('reports an unknown tool', async () => {
    expect(await runTool('drop_tables', {}, ctx().ctx)).toEqual({ ok: false, result: { error: 'unknown tool drop_tables' } });
  });

  it('turns upstream failures into data', async () => {
    const { ctx: c } = ctx([{ status: 400, body: { error: 'bad query' } }]);
    expect(await runTool('search_artists', { tags: ['doom metal'] }, c)).toEqual({ ok: false, result: { error: 'musicbrainz: bad query' } });
  });

  it('search_artists keeps the answer small: top tags and source links', async () => {
    const { ctx: c } = ctx([{ body: fixture('mb-artist-search.json') }]);
    const r = await runTool('search_artists', { tags: ['doom metal'], country: 'BR', formedFrom: 2015 }, c);
    const { artists } = r.result as { artists: { tags: string[]; source: string }[] };
    expect(r.ok).toBe(true);
    expect(artists.every((a) => a.tags.length <= 6 && a.source.startsWith('https://musicbrainz.org/artist/'))).toBe(true);
  });

  it('search_artists points to get_artist for links and flags thin tag coverage', async () => {
    const { ctx: c } = ctx([{ body: fixture('mb-artist-search.json') }, { body: fixture('mb-artist-search.json') }]);
    const byTag = (await runTool('search_artists', { tags: ['doom metal'], country: 'BR' }, c)).result as { note: string };
    expect(byTag.note).toMatch(/Call get_artist/);
    expect(byTag.note).toMatch(/Only 13 artist\(s\) carry all these tags.*likely incomplete/);
    const byName = (await runTool('search_artists', { name: 'Fossilization' }, c)).result as { note: string };
    expect(byName.note).not.toMatch(/likely incomplete/);
  });

  it('search_setlists without region returns one page of concerts without songs', async () => {
    const { ctx: c, sfmCalls } = ctx([], [{ body: fixture('setlistfm-search.json') }]);
    const r = await runTool('search_setlists', { artistMbid: MBID, year: 2026 }, c);
    const { concerts } = r.result as { concerts: Record<string, unknown>[] };
    expect(sfmCalls).toHaveLength(1);
    expect(concerts).toHaveLength(3);
    expect(concerts[0]).toMatchObject({ city: 'Barcelona', songCount: 4 });
    expect(concerts[0]).not.toHaveProperty('songs');
    expect((r.result as { note: string }).note).toMatch(/Call get_setlist/);
  });

  it('search_setlists with no match names the filters so the model can drop one', async () => {
    const { ctx: c } = ctx([], [{ status: 404, body: { code: 404, message: 'not found' } }]);
    const r = await runTool('search_setlists', { artistName: 'Sepultura', cityName: 'Barcelona', year: 2026 }, c);
    expect(r).toEqual({
      ok: true,
      result: {
        total: 0,
        concerts: [],
        note: 'No concerts match all of: artistName=Sepultura, cityName=Barcelona, year=2026. If the user did not ask for one of these filters, search again without it.',
      },
    });
  });

  it('search_setlists with a region scans up to 3 pages and keeps only that region', async () => {
    const { ctx: c, sfmCalls } = ctx([], [page(1, 5), page(2, 5), page(3, 5)]);
    const r = await runTool('search_setlists', { artistMbid: MBID, year: 2026, region: 'Europe' }, c);
    const res = r.result as { concerts: { region: string }[]; scannedPages: string };
    expect(sfmCalls.map((x) => x.url.searchParams.get('p'))).toEqual(['1', '2', '3']);
    expect(res.scannedPages).toBe('1-3 of 5');
    expect(res.concerts).toHaveLength(6);
    expect(res.concerts.every((x) => x.region === 'Europe')).toBe(true);
  });
});
