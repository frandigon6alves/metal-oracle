/**
 * Runs the golden questions on the local model and writes the report.
 *   pnpm eval                          every question; recorded answers first, network for new calls
 *   pnpm eval --case brazil-doom       one question (others keep their last result)
 *   pnpm eval --mode replay            recorded answers only: no network
 *   pnpm eval --mode record            refresh the recordings from the network
 *
 * Free: the model runs on Ollama and both music APIs are free. Nothing here calls a paid API.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { parseArgs, styleText } from 'node:util';
import { createOllama, runAgent } from '@metal-oracle/agent';
import { createMusicBrainz, setlistFmOrUnconfigured } from '@metal-oracle/core';
import { cases, TODAY } from './cases.ts';
import { grade, type Transcript } from './checks.ts';
import { loadRecording, recordingFetch, saveRecording, type Mode } from './recorder.ts';
import { renderReport, scoreLine, scoreOf, type CaseResult, type Results } from './report.ts';

const root = new URL('../', import.meta.url);
const RESULTS = new URL('results/latest.json', root);
const REPORT = new URL('REPORT.md', root);
const README = new URL('../README.md', root);

const { values } = parseArgs({
  options: {
    case: { type: 'string', multiple: true },
    mode: { type: 'string', default: 'auto' },
    model: { type: 'string' },
    'max-steps': { type: 'string', default: '6' },
  },
});

const mode = values.mode as Mode;
if (!['auto', 'replay', 'record'].includes(mode)) throw new Error(`--mode must be auto, replay or record, not ${mode}`);
const picked = values.case?.length ? cases.filter((c) => values.case!.includes(c.id)) : cases;
const unknown = (values.case ?? []).filter((id) => !cases.some((c) => c.id === id));
if (unknown.length) throw new Error(`unknown case: ${unknown.join(', ')}. Known: ${cases.map((c) => c.id).join(', ')}`);

const provider = createOllama(values.model ? { model: values.model } : {});
const contact = process.env.MUSICBRAINZ_CONTACT ?? 'https://github.com/frandigon6alves/metal-oracle';
// A replay sends nothing, so it needs no key and no spacing between requests.
const setlistKey = process.env.SETLISTFM_API_KEY ?? (mode === 'replay' ? 'replay' : undefined);
const http = mode === 'replay' ? { minIntervalMs: 0 } : {};

const previous = await readResults();
const fresh = new Map<string, CaseResult>();
const dim = (s: string) => styleText('dim', s);

console.error(dim(`${provider.name} · ${provider.model} · mode ${mode} · ${picked.length} question(s)`));
for (const c of picked) {
  const file = new URL(`recordings/${c.id}.json`, root);
  const store = await loadRecording(file.pathname);
  // Fresh clients per question: their cache must not carry answers from one question to the next.
  const fetch = recordingFetch(store, mode);
  const tools = {
    musicbrainz: createMusicBrainz({ contact, fetch, http }),
    setlistfm: setlistFmOrUnconfigured(setlistKey, { fetch, http }),
  };
  const transcript: Transcript = { calls: [], answer: '', stop: 'error' };
  const byId = new Map<string, Transcript['calls'][number]>();
  let steps = 0;
  let ms = 0;
  let error: string | undefined;

  process.stderr.write(`${c.id} `);
  for await (const ev of runAgent({
    provider,
    tools,
    question: c.question,
    maxSteps: Number(values['max-steps']),
    today: new Date(`${TODAY}T12:00:00Z`),
  })) {
    if (ev.type === 'tool_start') {
      const call = { name: ev.name, input: (ev.input ?? {}) as Record<string, unknown>, ok: true };
      transcript.calls.push(call);
      byId.set(ev.id, call);
      process.stderr.write(dim('·'));
    } else if (ev.type === 'tool_end') {
      const call = byId.get(ev.id);
      if (call) call.ok = ev.ok;
    } else if (ev.type === 'done') {
      transcript.answer = ev.answer;
      transcript.stop = ev.stop;
      steps = ev.steps;
      ms = ev.ms;
    } else if (ev.type === 'error') {
      error = ev.message;
    }
  }
  if (mode !== 'replay') await saveRecording(file.pathname, store);

  const checks = c.checks.map((check) => grade(check, transcript));
  const ok = checks.filter((x) => x.pass).length;
  console.error(` ${ok}/${checks.length} ${dim(`${(ms / 1000).toFixed(0)} s`)}${error ? styleText('red', ` ${error}`) : ''}`);
  for (const x of checks.filter((y) => !y.pass)) console.error(styleText('red', `  ✗ ${x.label}`));

  fresh.set(c.id, {
    id: c.id,
    question: c.question,
    model: provider.model,
    checks,
    calls: transcript.calls,
    answer: transcript.answer,
    steps,
    ms,
    ...(error ? { error } : {}),
  });
}

// Questions not run this time keep their last result; questions removed from cases.ts drop out.
const results: Results = {
  today: TODAY,
  cases: cases.flatMap((c) => {
    const r = fresh.get(c.id) ?? previous.cases.find((p) => p.id === c.id);
    return r ? [r] : [];
  }),
};
await writeFile(RESULTS, `${JSON.stringify(results, null, 2)}\n`);
await writeFile(REPORT, renderReport(results));
await updateReadme(scoreLine(scoreOf(results)));
console.error(`\n${scoreLine(scoreOf(results))}\nreport: evals/REPORT.md`);

async function readResults(): Promise<Results> {
  try {
    return JSON.parse(await readFile(RESULTS, 'utf8')) as Results;
  } catch {
    return { today: TODAY, cases: [] };
  }
}

/** Rewrites the score between the README's eval markers. */
async function updateReadme(line: string) {
  const text = await readFile(README, 'utf8');
  const next = text.replace(/(<!-- eval-score -->)[\s\S]*?(<!-- \/eval-score -->)/, `$1${line}$2`);
  if (next !== text) await writeFile(README, next);
}
