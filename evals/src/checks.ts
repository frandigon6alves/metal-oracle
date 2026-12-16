/**
 * Deterministic grading: each check reads what the agent did (its tool calls) and said (its
 * answer). No model grades another model, so a run costs nothing and gives the same score twice.
 */

export interface Transcript {
  calls: { name: string; input: Record<string, unknown>; ok: boolean }[];
  answer: string;
  stop: string;
}

export type Lang = 'en' | 'es' | 'pt';

export type Check =
  /** Some call to `tool` has every given arg (strings compare case-insensitively; an array arg must contain each given item). */
  | { kind: 'called'; tool: string; args?: Record<string, unknown> }
  | { kind: 'notCalled'; tool: string }
  /** No call to `tool` passes `arg`: the user never asked for that filter. */
  | { kind: 'withoutArg'; tool: string; arg: string }
  /** The answer contains every string (case-insensitive). */
  | { kind: 'says'; text: string[] }
  | { kind: 'matches'; pattern: RegExp; label: string }
  | { kind: 'neverMatches'; pattern: RegExp; label: string }
  /** The answer links to this host. */
  | { kind: 'cites'; host: string }
  | { kind: 'language'; lang: Lang }
  /** The agent finished on its own, within the step limit and without an error. */
  | { kind: 'finished' };

export interface CheckResult {
  label: string;
  pass: boolean;
}

export function describe(c: Check): string {
  switch (c.kind) {
    case 'called':
      return `calls ${c.tool}${c.args ? ` with ${JSON.stringify(c.args)}` : ''}`;
    case 'notCalled':
      return `does not call ${c.tool}`;
    case 'withoutArg':
      return `${c.tool} without ${c.arg}`;
    case 'says':
      return `says ${c.text.map((t) => `"${t}"`).join(', ')}`;
    case 'matches':
    case 'neverMatches':
      return c.label;
    case 'cites':
      return `links to ${c.host}`;
    case 'language':
      return `answers in ${c.lang}`;
    case 'finished':
      return 'finishes on its own';
  }
}

export function grade(c: Check, t: Transcript): CheckResult {
  return { label: describe(c), pass: passes(c, t) };
}

function passes(c: Check, t: Transcript): boolean {
  const answer = t.answer.toLowerCase();
  switch (c.kind) {
    case 'called':
      return t.calls.some((call) => call.name === c.tool && Object.entries(c.args ?? {}).every(([k, v]) => argMatches(call.input[k], v)));
    case 'notCalled':
      return !t.calls.some((call) => call.name === c.tool);
    case 'withoutArg':
      return !t.calls.some((call) => call.name === c.tool && call.input[c.arg] !== undefined);
    case 'says':
      return c.text.every((s) => answer.includes(s.toLowerCase()));
    case 'matches':
      return c.pattern.test(t.answer);
    case 'neverMatches':
      return !c.pattern.test(t.answer);
    case 'cites':
      return new RegExp(`https?://(www\\.)?${c.host.replace(/\./g, '\\.')}/`, 'i').test(t.answer);
    case 'language':
      return languageOf(t.answer) === c.lang;
    case 'finished':
      return t.stop === 'end';
  }
}

function argMatches(actual: unknown, expected: unknown): boolean {
  if (Array.isArray(expected)) {
    return Array.isArray(actual) && expected.every((e) => actual.some((a) => argMatches(a, e)));
  }
  if (typeof expected === 'string') return typeof actual === 'string' && actual.toLowerCase() === expected.toLowerCase();
  return actual === expected;
}

/** Words common in one of the three languages and rare in the other two. */
const MARKERS: Record<Lang, string[]> = {
  en: ['the', 'and', 'of', 'with', 'from', 'was', 'were', 'is', 'are', 'in', 'which', 'they'],
  es: ['el', 'los', 'las', 'del', 'y', 'con', 'fue', 'es', 'son', 'una', 'en', 'tocó', 'canciones'],
  pt: ['os', 'do', 'da', 'dos', 'das', 'e', 'com', 'foi', 'é', 'são', 'uma', 'em', 'não', 'bandas'],
};

export function languageOf(text: string): Lang {
  const words = text
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, ' ')
    .split(/[^\p{L}]+/u)
    .filter(Boolean);
  const score = (lang: Lang) => {
    const own = new Set(MARKERS[lang]);
    return words.filter((w) => own.has(w)).length;
  };
  const ranked = (Object.keys(MARKERS) as Lang[]).map((l) => [l, score(l)] as const).sort((a, b) => b[1] - a[1]);
  return ranked[0]![0];
}
