/**
 * Runs in CI, where there is no model: it checks the report committed by the last `pnpm eval`.
 * Fails when the score drops below the floor, or when cases.ts changed and nobody re-ran the evals.
 */
import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { cases, MIN_SCORE } from '../src/cases.ts';
import { describe } from '../src/checks.ts';
import { renderReport, scoreLine, scoreOf, type Results } from '../src/report.ts';

const root = new URL('../', import.meta.url);
const results = JSON.parse(await readFile(new URL('results/latest.json', root), 'utf8')) as Results;

it('covers every question with the checks defined today', () => {
  expect(results.cases.map((c) => c.id)).toEqual(cases.map((c) => c.id));
  for (const c of cases) {
    const r = results.cases.find((x) => x.id === c.id)!;
    expect(r.checks.map((x) => x.label), `${c.id}: re-run pnpm eval --case ${c.id}`).toEqual(c.checks.map(describe));
  }
});

it(`scores at least ${MIN_SCORE * 100}%`, () => {
  expect(scoreOf(results).ratio).toBeGreaterThanOrEqual(MIN_SCORE);
});

it('has a report and a README score that match the results', async () => {
  expect(await readFile(new URL('REPORT.md', root), 'utf8')).toBe(renderReport(results));
  const readme = await readFile(new URL('../README.md', root), 'utf8');
  expect(readme).toContain(`<!-- eval-score -->${scoreLine(scoreOf(results))}<!-- /eval-score -->`);
});

it('has a recording for every question that called a tool, so a re-run needs no network', async () => {
  for (const r of results.cases) {
    const rec = JSON.parse(await readFile(new URL(`recordings/${r.id}.json`, root), 'utf8')) as object;
    if (r.calls.length > 0) expect(Object.keys(rec).length, r.id).toBeGreaterThan(0);
  }
});
