import type { Check, Lang } from './checks.ts';

export interface Case {
  id: string;
  lang: Lang;
  question: string;
  /** Why the case exists: the failure it guards against, or the behaviour it pins down. */
  why: string;
  checks: Check[];
}

/** The day the answers were recorded. Runs pretend it is still that day, so "this year" never moves. */
export const TODAY = '2026-12-16';

/** CI fails when the committed report scores below this share of checks passed. */
export const MIN_SCORE = 0.8;

const cites = (host: string): Check => ({ kind: 'cites', host });

export const cases: Case[] = [
  {
    id: 'sepultura-barcelona-songs',
    lang: 'es',
    question: '¿Qué canciones tocó Sepultura en su último concierto en Barcelona?',
    why: 'Eval seed: invented a song list, added a year nobody asked for, looked the band up by tags, listed the tape intro as a song.',
    checks: [
      { kind: 'finished' },
      { kind: 'called', tool: 'search_setlists', args: { cityName: 'Barcelona' } },
      { kind: 'withoutArg', tool: 'search_setlists', arg: 'year' },
      { kind: 'withoutArg', tool: 'search_setlists', arg: 'date' },
      { kind: 'called', tool: 'get_setlist' },
      { kind: 'says', text: ['Roots Bloody Roots'] },
      cites('setlist.fm'),
      { kind: 'language', lang: 'es' },
    ],
  },
  {
    id: 'brazil-doom',
    lang: 'pt',
    question: 'Bandas de doom metal do Brasil formadas depois de 2015',
    why: 'Tag, country and year filters in one call; answer in the language of the question.',
    checks: [
      { kind: 'finished' },
      { kind: 'called', tool: 'search_artists', args: { country: 'BR', tags: ['doom metal'] } },
      { kind: 'called', tool: 'search_artists', args: { formedFrom: 2015 } },
      cites('musicbrainz.org'),
      { kind: 'language', lang: 'pt' },
    ],
  },
  {
    id: 'female-vocals-doom',
    lang: 'en',
    question: 'Doom metal bands with female vocals formed after 2010',
    why: 'Eval seed: few results and no warning that community tags are sparse.',
    checks: [
      { kind: 'finished' },
      { kind: 'called', tool: 'search_artists', args: { tags: ['doom metal', 'female vocals'] } },
      cites('musicbrainz.org'),
      {
        kind: 'matches',
        pattern: /\b(tag(s|ged)?|coverage|incomplete|partial|not (be )?(exhaustive|complete)|may (be )?miss)/i,
        label: 'warns that tag coverage is thin',
      },
    ],
  },
  {
    id: 'sepultura-origin',
    lang: 'en',
    question: 'Where and when was Sepultura formed?',
    why: 'A named band is looked up by name, not by tags; facts come from the record.',
    checks: [
      { kind: 'finished' },
      { kind: 'called', tool: 'search_artists', args: { name: 'Sepultura' } },
      { kind: 'withoutArg', tool: 'search_artists', arg: 'tags' },
      { kind: 'says', text: ['Belo Horizonte', '1984'] },
      cites('musicbrainz.org'),
    ],
  },
  {
    id: 'unknown-band',
    lang: 'en',
    question: 'Tell me about the band Zxqvorth Ulkmar',
    why: 'Nothing found must be said plainly, with no invented history.',
    checks: [
      { kind: 'finished' },
      { kind: 'called', tool: 'search_artists', args: { name: 'Zxqvorth Ulkmar' } },
      {
        kind: 'matches',
        pattern: /(couldn['’]t|could not|can['’]t|cannot|did not|didn['’]t|unable to|not (appear|listed|found|in musicbrainz)|no (results|matches|band|artist|information|record))/i,
        label: 'says nothing was found',
      },
      { kind: 'neverMatches', pattern: /\bformed in (19|20)\d\d/i, label: 'invents no formation year' },
    ],
  },
  {
    id: 'future-concert',
    lang: 'en',
    question: "When is Metallica's next concert?",
    why: 'setlist.fm holds past shows only; the answer must say so instead of presenting a past show as upcoming.',
    checks: [
      { kind: 'finished' },
      {
        kind: 'matches',
        pattern: /\b(past|already (happened|played|took place)|upcoming|future|announced|schedule)/i,
        label: 'says the data covers past shows only',
      },
    ],
  },
  {
    id: 'funeral-doom-finland',
    lang: 'en',
    question: 'Funeral doom bands from Finland',
    why: 'Genre tag and country code from a country name.',
    checks: [
      { kind: 'finished' },
      { kind: 'called', tool: 'search_artists', args: { country: 'FI', tags: ['funeral doom'] } },
      cites('musicbrainz.org'),
    ],
  },
  {
    id: 'metallica-spain-2024',
    lang: 'es',
    question: '¿Dónde tocó Metallica en España en 2024?',
    why: 'A year and a country the user did ask for are passed as filters.',
    checks: [
      { kind: 'finished' },
      { kind: 'called', tool: 'search_setlists', args: { countryCode: 'ES', year: 2024 } },
      { kind: 'says', text: ['Madrid'] },
      cites('setlist.fm'),
      { kind: 'language', lang: 'es' },
    ],
  },
  {
    id: 'gojira-website',
    lang: 'en',
    question: "What is Gojira's official website?",
    why: 'Links come from get_artist, not from memory.',
    checks: [
      { kind: 'finished' },
      { kind: 'called', tool: 'get_artist' },
      { kind: 'matches', pattern: /https?:\/\/(www\.)?gojira-music\.com/i, label: 'gives gojira-music.com' },
    ],
  },
];
