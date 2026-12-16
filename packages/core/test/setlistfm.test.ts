import { describe, expect, it } from 'vitest';
import { createSetlistFm, fromApiDate, toApiDate } from '../src/setlistfm.ts';
import { fakeClock, fakeFetch, fixture } from './helpers.ts';

function sfm(replies: Parameters<typeof fakeFetch>[0]) {
  const f = fakeFetch(replies);
  return { sfm: createSetlistFm({ apiKey: 'test-key', fetch: f.fetch, http: fakeClock().http }), calls: f.calls };
}

describe('dates', () => {
  it('converts between ISO and setlist.fm dd-MM-yyyy', () => {
    expect(fromApiDate('14-06-2026')).toBe('2026-06-14');
    expect(toApiDate('2026-06-14')).toBe('14-06-2026');
    expect(() => toApiDate('14/06/2026')).toThrow('YYYY-MM-DD');
  });
});

describe('setlist.fm client', () => {
  it('sends the API key and maps concerts, regions and songs', async () => {
    const { sfm: client, calls } = sfm([{ body: fixture('setlistfm-search.json') }]);
    const res = await client.searchSetlists({ artistMbid: '00000000-0000-4000-8000-000000000001', year: 2026 });
    expect(calls[0]!.headers['x-api-key']).toBe('test-key');
    expect(calls[0]!.url.searchParams.get('year')).toBe('2026');
    expect(res).toMatchObject({ total: 3, page: 1, pages: 1 });

    const [barcelona, saoPaulo] = res.setlists;
    expect(barcelona).toMatchObject({ date: '2026-06-14', city: 'Barcelona', countryCode: 'ES', region: 'Europe', tour: 'European Tour 2026' });
    expect(barcelona!.coords).toEqual({ lat: 41.3888, lng: 2.159 });
    expect(barcelona!.songs.map((s) => s.name)).toEqual(['Intro', 'First Song', 'Second Song', 'Planet Caravan', 'Last Song']);
    expect(barcelona!.songs.find((s) => s.name === 'Intro')!.tape).toBe(true);
    expect(barcelona!.songs.find((s) => s.name === 'Planet Caravan')!.coverOf).toBe('Black Sabbath');
    expect(barcelona!.songs.find((s) => s.name === 'Last Song')!.encore).toBe(true);
    expect(saoPaulo).toMatchObject({ region: 'South America', tour: null, songs: [] });
  });

  it('treats 404 (setlist.fm "no results") as an empty page', async () => {
    const { sfm: client } = sfm([{ status: 404, body: { code: 404, status: 'Not Found', message: 'not found' } }]);
    await expect(client.searchSetlists({ artistName: 'Nobody' })).resolves.toEqual({ total: 0, page: 1, pages: 0, setlists: [] });
  });

  it('sends dates in the API format', async () => {
    const { sfm: client, calls } = sfm([{ status: 404 }]);
    await client.searchSetlists({ date: '2026-06-14' });
    expect(calls[0]!.url.searchParams.get('date')).toBe('14-06-2026');
  });

  it('refuses a search without filters', async () => {
    const { sfm: client } = sfm([]);
    await expect(client.searchSetlists({ page: 2 })).rejects.toThrow('at least one filter');
  });
});

describe('setlistFmOrUnconfigured', () => {
  it('without a key, fails each call saying how to get one instead of failing at startup', async () => {
    const { setlistFmOrUnconfigured } = await import('../src/setlistfm.ts');
    const client = setlistFmOrUnconfigured(undefined);
    await expect(client.searchSetlists({ artistName: 'Sepultura' })).rejects.toThrow(/SETLISTFM_API_KEY/);
    await expect(client.getSetlist('53be6b71')).rejects.toThrow(/setlist\.fm\/settings\/api/);
  });
});
