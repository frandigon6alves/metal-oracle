import type { Turn } from '@/lib/conversation.ts';

export const MBID = '00000000-0000-4000-8000-000000000001';

/** A finished turn shaped like real tool results (sample data, not real bands). */
export function sampleTurn(over: Partial<Turn> = {}): Turn {
  return {
    id: 't1',
    question: 'Doom bands from Brazil?',
    status: 'done',
    text: 'Only **Velvet Pyre** toured: see [setlist.fm](https://www.setlist.fm/x).',
    historyBefore: [],
    tools: [
      {
        id: 'c1',
        name: 'search_artists',
        input: { tags: ['doom metal'], country: 'BR' },
        status: 'ok',
        ms: 1100,
        result: {
          total: 2,
          artists: [
            { mbid: MBID, name: 'Velvet Pyre', country: 'BR', area: 'Curitiba', formed: '2019', tags: ['stoner doom'], source: 'https://musicbrainz.org/artist/a' },
            { mbid: '00000000-0000-4000-8000-000000000002', name: 'Grave Orchid', country: 'BR', area: null, formed: '2021', tags: [], source: 'https://musicbrainz.org/artist/b' },
          ],
        },
      },
      {
        id: 'c2',
        name: 'search_setlists',
        input: { artistMbid: MBID },
        status: 'ok',
        ms: 900,
        result: {
          total: 9,
          note: 'Song names are not in this list.',
          concerts: [
            { id: 's1', date: '2026-06-14', artist: 'Velvet Pyre', venue: 'Sala Apolo', city: 'Barcelona', country: 'Spain', countryCode: 'ES', coords: { lat: 41.39, lng: 2.17 }, tour: 'Embers', songCount: 3, source: 'https://www.setlist.fm/s1' },
            { id: 's2', date: '2026-06-18', artist: 'Velvet Pyre', venue: 'Turock', city: 'Essen', country: 'Germany', countryCode: 'DE', coords: { lat: 51.46, lng: 7.01 }, tour: null, songCount: 0, source: 'https://www.setlist.fm/s2' },
          ],
        },
      },
      {
        id: 'c3',
        name: 'get_setlist',
        input: { id: 's1' },
        status: 'ok',
        ms: 700,
        result: {
          id: 's1',
          date: '2026-06-14',
          artist: { mbid: MBID, name: 'Velvet Pyre' },
          venue: 'Sala Apolo',
          city: 'Barcelona',
          country: 'Spain',
          coords: { lat: 41.39, lng: 2.17 },
          tour: 'Embers',
          source: 'https://www.setlist.fm/s1',
          songs: [
            { name: 'Intro', encore: false, coverOf: null, tape: true },
            { name: 'Hollow Sun', encore: false, coverOf: null, tape: false },
            { name: 'Planet Caravan', encore: false, coverOf: 'Black Sabbath', tape: false },
            { name: 'Pyre', encore: true, coverOf: null, tape: false },
          ],
        },
      },
    ],
    ...over,
  };
}
