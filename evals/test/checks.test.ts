import { describe as group, expect, it } from 'vitest';
import { grade, languageOf, type Check, type Transcript } from '../src/checks.ts';

const t: Transcript = {
  stop: 'end',
  calls: [
    { name: 'search_setlists', input: { artistName: 'Sepultura', cityName: 'barcelona' }, ok: true },
    { name: 'get_setlist', input: { id: '53be6b71' }, ok: true },
    { name: 'search_artists', input: { tags: ['doom metal', 'female vocals'], country: 'BR' }, ok: true },
  ],
  answer:
    'Sepultura tocó en la Sala 2 el 12 de noviembre de 2022. Las canciones fueron Roots Bloody Roots y otras. ' +
    'Fuente: https://www.setlist.fm/setlist/sepultura/2022/x.html',
};
const pass = (c: Check) => grade(c, t).pass;

group('grade', () => {
  it('matches tool calls by name and partial args, case-insensitively', () => {
    expect(pass({ kind: 'called', tool: 'search_setlists', args: { cityName: 'Barcelona' } })).toBe(true);
    expect(pass({ kind: 'called', tool: 'search_setlists', args: { cityName: 'Madrid' } })).toBe(false);
    expect(pass({ kind: 'called', tool: 'search_artists', args: { tags: ['female vocals'] } })).toBe(true);
    expect(pass({ kind: 'called', tool: 'search_artists', args: { tags: ['funeral doom'] } })).toBe(false);
    expect(pass({ kind: 'called', tool: 'get_artist' })).toBe(false);
    expect(pass({ kind: 'notCalled', tool: 'get_artist' })).toBe(true);
  });

  it('flags a filter the user never asked for', () => {
    expect(pass({ kind: 'withoutArg', tool: 'search_setlists', arg: 'year' })).toBe(true);
    expect(pass({ kind: 'withoutArg', tool: 'search_setlists', arg: 'cityName' })).toBe(false);
  });

  it('reads the answer', () => {
    expect(pass({ kind: 'says', text: ['roots bloody roots', 'Sala 2'] })).toBe(true);
    expect(pass({ kind: 'says', text: ['Roots Bloody Roots', 'Refuse/Resist'] })).toBe(false);
    expect(pass({ kind: 'cites', host: 'setlist.fm' })).toBe(true);
    expect(pass({ kind: 'cites', host: 'musicbrainz.org' })).toBe(false);
    expect(pass({ kind: 'matches', pattern: /2022/, label: 'year' })).toBe(true);
    expect(pass({ kind: 'neverMatches', pattern: /2022/, label: 'no year' })).toBe(false);
  });

  it('fails a run that did not finish', () => {
    expect(pass({ kind: 'finished' })).toBe(true);
    expect(grade({ kind: 'finished' }, { ...t, stop: 'max_steps' }).pass).toBe(false);
  });

  it('labels each check for the report', () => {
    expect(grade({ kind: 'withoutArg', tool: 'search_setlists', arg: 'year' }, t).label).toBe('search_setlists without year');
  });
});

group('languageOf', () => {
  it('tells English, Spanish and Portuguese apart', () => {
    expect(languageOf('The band was formed in 1984 and they are from Belo Horizonte.')).toBe('en');
    expect(languageOf('La banda se formó en 1984 y es de Belo Horizonte, con los hermanos Cavalera.')).toBe('es');
    expect(languageOf('A banda foi formada em 1984 e é de Belo Horizonte, com os irmãos Cavalera. Não há dados.')).toBe('pt');
  });

  it('ignores links', () => {
    expect(languageOf('Sepultura tocó en la Sala 2. https://www.setlist.fm/the-band-and-the-show-of-the-year')).toBe('es');
  });
});
