import { describe, expect, it } from 'vitest';
import { buildArtistQuery, createMusicBrainz } from '../src/musicbrainz.ts';
import { fakeClock, fakeFetch, fixture } from './helpers.ts';

function mb(replies: Parameters<typeof fakeFetch>[0]) {
  const f = fakeFetch(replies);
  return { mb: createMusicBrainz({ contact: 'https://example.com', fetch: f.fetch, http: fakeClock().http }), calls: f.calls };
}

describe('buildArtistQuery', () => {
  it('joins tags, country and formation years with AND', () => {
    expect(buildArtistQuery({ tags: ['Doom Metal', 'female vocals'], country: 'br', formedFrom: 2015 })).toBe(
      'tag:"doom metal" AND tag:"female vocals" AND country:BR AND begin:[2015 TO *]',
    );
  });

  it('closes the year range at the end of formedTo', () => {
    expect(buildArtistQuery({ formedFrom: 1990, formedTo: 1995 })).toBe('begin:[1990 TO 1995-12-31]');
  });

  it('escapes quotes in names', () => {
    expect(buildArtistQuery({ name: 'The "Band"' })).toBe('artist:"The \\"Band\\""');
  });
});

describe('MusicBrainz client', () => {
  it('sends the mandatory User-Agent and maps the search (recorded response)', async () => {
    const { mb: client, calls } = mb([{ body: fixture('mb-artist-search.json') }]);
    const res = await client.searchArtists({ tags: ['doom metal'], country: 'BR', formedFrom: 2015, limit: 5 });
    expect(calls[0]!.headers['User-Agent']).toBe('metal-oracle/0.1.0 ( https://example.com )');
    expect(calls[0]!.url.searchParams.get('query')).toBe('tag:"doom metal" AND country:BR AND begin:[2015 TO *]');
    expect(res.total).toBe(13);
    expect(res.artists).toHaveLength(5);
    for (const a of res.artists) {
      expect(a.country).toBe('BR');
      expect(Number(a.formed?.slice(0, 4))).toBeGreaterThanOrEqual(2015);
      expect(a.source).toBe(`https://musicbrainz.org/artist/${a.mbid}`);
    }
  });

  it('refuses a search without filters', async () => {
    const { mb: client } = mb([]);
    await expect(client.searchArtists({})).rejects.toThrow('at least one filter');
  });

  it('returns genres, tags and links of one artist (recorded response)', async () => {
    const { mb: client, calls } = mb([{ body: fixture('mb-artist-lookup.json') }]);
    const a = await client.getArtist('7b0b9a3e-0000-4000-8000-000000000000');
    expect(calls[0]!.url.searchParams.get('inc')).toBe('tags genres url-rels');
    expect(a.name).toBe('Fossilization');
    expect(a.tags).toContain('death-doom metal');
    expect(a.links).toContainEqual({ type: 'bandcamp', url: 'https://fossilization.bandcamp.com/' });
  });

  it('keeps where a band formed apart from where it is based', async () => {
    const { mb: client } = mb([{ body: fixture('mb-artist-lookup.json') }]);
    const a = await client.getArtist('7b0b9a3e-0000-4000-8000-000000000000');
    expect(a.formedIn).toBe('São Paulo');
  });

  it('answers a guessed id with how to get a real one', async () => {
    const { mb: client } = mb([{ status: 404, body: { error: 'Not Found' } }]);
    await expect(client.getArtist('d585f65f-555e-4f5e-8f5e-5f5e5f5e5f5e')).rejects.toThrow('search by name first, never guess an id');
  });

  it('needs a contact for the User-Agent', () => {
    expect(() => createMusicBrainz({ contact: '' })).toThrow('contact');
  });
});
