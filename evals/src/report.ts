import type { CheckResult } from './checks.ts';

export interface CaseResult {
  id: string;
  question: string;
  model: string;
  checks: CheckResult[];
  calls: { name: string; input: Record<string, unknown>; ok: boolean }[];
  answer: string;
  steps: number;
  ms: number;
  /** Set when the case could not run at all (model down, a call missing from the recording). */
  error?: string;
}

export interface Results {
  today: string;
  cases: CaseResult[];
}

export interface Score {
  checks: number;
  passed: number;
  cases: number;
  casesPassed: number;
  /** Share of checks passed, 0 to 1. */
  ratio: number;
}

export function scoreOf(results: Results): Score {
  const all = results.cases.flatMap((c) => c.checks);
  const passed = all.filter((c) => c.pass).length;
  return {
    checks: all.length,
    passed,
    cases: results.cases.length,
    casesPassed: results.cases.filter((c) => c.checks.length > 0 && c.checks.every((x) => x.pass)).length,
    ratio: all.length ? passed / all.length : 0,
  };
}

export function scoreLine(s: Score): string {
  return `${s.passed}/${s.checks} checks (${Math.round(s.ratio * 100)}%), ${s.casesPassed}/${s.cases} questions fully right`;
}

export function renderReport(results: Results): string {
  const s = scoreOf(results);
  const models = [...new Set(results.cases.map((c) => c.model))].join(', ');
  const lines = [
    '# Eval report',
    '',
    '<!-- Written by `pnpm eval`. Do not edit by hand. -->',
    '',
    `**${scoreLine(s)}** · model ${models} · data recorded on ${results.today}`,
    '',
    'Each question runs the agent on a local model against recorded MusicBrainz and setlist.fm',
    'answers. Checks are plain code over the tool calls and the answer: no model grades another.',
    '',
    '| Question | Checks | Time | Failed |',
    '|---|---|---|---|',
  ];
  for (const c of results.cases) {
    const ok = c.checks.filter((x) => x.pass).length;
    const failed = c.error ? `error: ${c.error}` : c.checks.filter((x) => !x.pass).map((x) => x.label).join('; ');
    lines.push(`| ${esc(c.question)} | ${ok}/${c.checks.length} | ${(c.ms / 1000).toFixed(0)} s | ${esc(failed) || '—'} |`);
  }
  lines.push('', '## Answers', '');
  for (const c of results.cases) {
    lines.push(`### ${c.question}`, '');
    lines.push(c.calls.length ? c.calls.map((x) => `- \`${x.name}\` ${'`'}${JSON.stringify(x.input)}${'`'}${x.ok ? '' : ' (failed)'}`).join('\n') : '- no tool calls');
    lines.push('', ...c.answer.trim().split('\n').map((l) => `> ${l}`), '');
  }
  return `${lines.join('\n').trimEnd()}\n`;
}

function esc(s: string): string {
  return s.replace(/\|/g, '\\|').replace(/\n/g, ' ');
}
