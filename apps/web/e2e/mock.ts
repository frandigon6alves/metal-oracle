import type { Page, Route } from '@playwright/test';
import { sampleTurn } from '../test/fixtures.ts';

type Ev = Record<string, unknown>;

const sse = (events: Ev[]) => events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('');

/** The events of a full answer built from the sample turn: three lookups, then the answer. */
export function answerEvents(answer = sampleTurn().text): Ev[] {
  const tools = sampleTurn().tools;
  return [
    { type: 'meta', provider: 'ollama', model: 'qwen3:8b' },
    { type: 'step', step: 1 },
    { type: 'text', delta: 'Let me look that up.' },
    ...tools.flatMap((r) => [
      { type: 'tool_start', id: r.id, name: r.name, input: r.input },
      { type: 'tool_end', id: r.id, name: r.name, ok: true, ms: r.ms, result: r.result },
    ]),
    { type: 'step', step: 2 },
    ...answer.split(/(?<= )/).map((delta) => ({ type: 'text', delta })),
    {
      type: 'done',
      answer,
      stop: 'end',
      steps: 2,
      ms: 3300,
      costUsd: 0,
      usage: { inputTokens: 900, outputTokens: 80, cacheReadTokens: 0, cacheWriteTokens: 0 },
      messages: [{ role: 'user', content: 'q' }, { role: 'assistant', text: answer, toolCalls: [] }],
    },
  ];
}

/** Answers each /api/ask call with the next handler; records the request bodies. */
export async function mockAsk(page: Page, handlers: ((route: Route) => Promise<void>)[]) {
  const bodies: { question: string; history: unknown[] }[] = [];
  await page.route('**/api/ask', async (route) => {
    bodies.push(route.request().postDataJSON());
    const next = handlers.shift();
    if (!next) throw new Error('unexpected /api/ask call');
    await next(route);
  });
  return bodies;
}

export const stream = (events: Ev[]) => (route: Route) =>
  route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream' }, body: sse(events) });

/** Never answers within the test: the page shows its running state until the user stops it. */
export const hang = () => () => new Promise<void>(() => {});

export const fail = (status: number) => (route: Route) => route.fulfill({ status, body: '{"error":"boom"}' });
