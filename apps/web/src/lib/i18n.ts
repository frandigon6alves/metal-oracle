export const LANGS = ['en', 'es'] as const;
export type Lang = (typeof LANGS)[number];

export function isLang(x: string): x is Lang {
  return (LANGS as readonly string[]).includes(x);
}

/** Picks the first supported language from an Accept-Language header. */
export function langFromHeader(header: string | null): Lang {
  for (const part of (header ?? '').split(',')) {
    const code = part.split(';')[0]?.trim().slice(0, 2).toLowerCase() ?? '';
    if (isLang(code)) return code;
  }
  return 'en';
}

const en = {
  metaTitle: 'Metal Oracle: ask about metal bands, tours and setlists',
  metaDescription:
    'Ask about heavy metal in plain language. Answers come from MusicBrainz and setlist.fm, with every lookup shown.',
  heroTitle: 'Ask about metal',
  heroBody: 'Bands, tours and setlists, answered from MusicBrainz and setlist.fm. You see every lookup the oracle makes.',
  newQuestion: 'New question',
  language: 'Language',
  trace: 'Agent trace',
  hide: 'Hide',
  show: 'Show',
  running: 'Running',
  done: 'Done',
  failed: 'Failed',
  lookups: (n: number) => (n === 1 ? '1 lookup' : `${n} lookups`),
  thinking: 'Thinking…',
  coverage:
    'Genre tags come from the MusicBrainz community, so smaller bands may be missing. Concerts are only those someone added to setlist.fm.',
  concertsTitle: 'Concerts',
  showAll: (n: number) => `Show all ${n}`,
  showFewer: 'Show fewer',
  bandsTitle: 'Bands',
  stop: 'Stop',
  copy: 'Copy answer',
  copied: 'Copied',
  retry: 'Try again',
  stopped: 'Stopped.',
  error: 'Something went wrong:',
  maxSteps: 'The oracle stopped after too many lookups. Try a narrower question.',
  refused: 'The model declined to answer this question.',
  askLabel: 'Ask about metal',
  placeholder: 'Ask about bands, tours, setlists…',
  send: 'Send',
  mapTitle: 'Where they played',
  mapAlt: (cities: string) => `Map of the concerts: ${cities}`,
  shows: (n: number) => (n === 1 ? '1 show' : `${n} shows`),
  countries: (n: number) => (n === 1 ? '1 country' : `${n} countries`),
  setlist: 'Setlist',
  setlistMissing: 'The songs of this concert were not looked up yet.',
  askSongs: 'Ask for the songs',
  askSongsQuestion: (band: string, venue: string, date: string) => `Which songs did ${band} play at ${venue} on ${date}?`,
  viewOn: 'View on',
  encore: 'Encore',
  tape: 'from tape',
  coverOf: (artist: string) => `${artist} cover`,
  songs: (n: number) => (n === 1 ? '1 song' : `${n} songs`),
  formed: 'formed',
  artists: (shown: number, total: number) => (shown === total ? `${total} artists` : `${shown} of ${total} artists`),
  concerts: (shown: number, total: number) => (shown === total ? `${total} concerts` : `${shown} of ${total} concerts`),
  noConcerts: 'no concerts',
  suggestions: [
    'Doom metal bands from Brazil formed after 2015',
    'Which songs did Sepultura play at their last show in Barcelona?',
    'Funeral doom bands from Finland',
  ],
  footer: 'Data from MusicBrainz (CC0) and setlist.fm. Answers can be wrong: follow the source links.',
};

export type Dict = typeof en;

const es: Dict = {
  metaTitle: 'Metal Oracle: pregunta por bandas, giras y setlists de metal',
  metaDescription:
    'Pregunta por heavy metal con tus palabras. Las respuestas salen de MusicBrainz y setlist.fm, y ves cada consulta.',
  heroTitle: 'Pregunta sobre metal',
  heroBody: 'Bandas, giras y setlists, respondidos con datos de MusicBrainz y setlist.fm. Ves cada consulta que hace el oráculo.',
  newQuestion: 'Nueva pregunta',
  language: 'Idioma',
  trace: 'Rastro del agente',
  hide: 'Ocultar',
  show: 'Mostrar',
  running: 'En curso',
  done: 'Hecho',
  failed: 'Falló',
  lookups: (n) => (n === 1 ? '1 consulta' : `${n} consultas`),
  thinking: 'Pensando…',
  coverage:
    'Las etiquetas de género vienen de la comunidad de MusicBrainz, así que pueden faltar bandas pequeñas. Solo aparecen los conciertos que alguien añadió a setlist.fm.',
  concertsTitle: 'Conciertos',
  showAll: (n) => `Mostrar los ${n}`,
  showFewer: 'Mostrar menos',
  bandsTitle: 'Bandas',
  stop: 'Detener',
  copy: 'Copiar respuesta',
  copied: 'Copiada',
  retry: 'Reintentar',
  stopped: 'Detenido.',
  error: 'Algo falló:',
  maxSteps: 'El oráculo se detuvo tras demasiadas consultas. Prueba una pregunta más concreta.',
  refused: 'El modelo no quiso responder a esta pregunta.',
  askLabel: 'Pregunta sobre metal',
  placeholder: 'Pregunta por bandas, giras, setlists…',
  send: 'Enviar',
  mapTitle: 'Dónde tocaron',
  mapAlt: (cities) => `Mapa de los conciertos: ${cities}`,
  shows: (n) => (n === 1 ? '1 concierto' : `${n} conciertos`),
  countries: (n) => (n === 1 ? '1 país' : `${n} países`),
  setlist: 'Setlist',
  setlistMissing: 'Todavía no se consultaron las canciones de este concierto.',
  askSongs: 'Pedir las canciones',
  askSongsQuestion: (band, venue, date) => `¿Qué canciones tocó ${band} en ${venue} el ${date}?`,
  viewOn: 'Ver en',
  encore: 'Bis',
  tape: 'grabada',
  coverOf: (artist) => `versión de ${artist}`,
  songs: (n) => (n === 1 ? '1 canción' : `${n} canciones`),
  formed: 'formada en',
  artists: (shown, total) => (shown === total ? `${total} artistas` : `${shown} de ${total} artistas`),
  concerts: (shown, total) => (shown === total ? `${total} conciertos` : `${shown} de ${total} conciertos`),
  noConcerts: 'ningún concierto',
  suggestions: [
    'Bandas de doom metal de Brasil formadas después de 2015',
    '¿Qué canciones tocó Sepultura en su último concierto en Barcelona?',
    'Bandas de funeral doom de Finlandia',
  ],
  footer: 'Datos de MusicBrainz (CC0) y setlist.fm. Las respuestas pueden fallar: sigue los enlaces a la fuente.',
};

export const dictionaries: Record<Lang, Dict> = { en, es };
