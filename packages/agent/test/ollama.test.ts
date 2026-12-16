import { describe, expect, it } from 'vitest';
import { createOllama } from '../src/providers/ollama.ts';
import type { AgentMessage, ProviderEvent } from '../src/types.ts';
import { collect } from './helpers.ts';

/** Ollama answers with NDJSON; split the bytes mid-line to prove the parser buffers. */
function ndjsonResponse(lines: unknown[], cut = 7): Response {
  const text = lines.map((l) => JSON.stringify(l)).join('\n') + '\n';
  const bytes = new TextEncoder().encode(text);
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      for (let i = 0; i < bytes.length; i += cut) c.enqueue(bytes.slice(i, i + cut));
      c.close();
    },
  });
  return new Response(body, { status: 200 });
}

function fakeFetch(response: () => Response) {
  const bodies: Record<string, unknown>[] = [];
  const fetch = (async (_url: string, init: RequestInit) => {
    bodies.push(JSON.parse(String(init.body)));
    return response();
  }) as typeof globalThis.fetch;
  return { fetch, bodies };
}

const tools = [{ name: 'search_artists', description: 'Find bands', inputSchema: { type: 'object' } }];
const history: AgentMessage[] = [
  { role: 'user', content: 'doom from Brazil?' },
  { role: 'assistant', text: '', toolCalls: [{ id: 'call_1', name: 'search_artists', input: { country: 'BR' } }] },
  { role: 'tool', results: [{ id: 'call_1', name: 'search_artists', ok: true, content: '{"total":0}' }] },
];

describe('createOllama', () => {
  it('streams text and reads usage from the last chunk', async () => {
    const { fetch, bodies } = fakeFetch(() =>
      ndjsonResponse([
        { message: { role: 'assistant', content: 'No bands ' }, done: false },
        { message: { role: 'assistant', content: 'found.' }, done: false },
        { message: { role: 'assistant', content: '' }, done: true, done_reason: 'stop', prompt_eval_count: 812, eval_count: 9 },
      ]),
    );
    const ollama = createOllama({ fetch });
    const events = await collect(ollama.turn({ system: 'rules', messages: history, tools }));

    expect(events.filter((e) => e.type === 'text').map((e) => (e as { delta: string }).delta)).toEqual(['No bands ', 'found.']);
    expect(events.at(-1)).toEqual({
      type: 'done',
      message: { role: 'assistant', text: 'No bands found.', toolCalls: [] },
      usage: { inputTokens: 812, outputTokens: 9 },
      stop: 'end',
    } satisfies ProviderEvent);

    const body = bodies[0]!;
    expect(body).toMatchObject({ model: 'qwen3:8b', stream: true, think: false, options: { num_ctx: 16384, temperature: 0 } });
    expect(body.tools).toEqual([{ type: 'function', function: { name: 'search_artists', description: 'Find bands', parameters: { type: 'object' } } }]);
    expect(body.messages).toEqual([
      { role: 'system', content: 'rules' },
      { role: 'user', content: 'doom from Brazil?' },
      { role: 'assistant', content: '', tool_calls: [{ function: { name: 'search_artists', arguments: { country: 'BR' } } }] },
      { role: 'tool', tool_name: 'search_artists', content: '{"total":0}' },
    ]);
  });

  it('turns tool_calls into tool calls with ids', async () => {
    const { fetch } = fakeFetch(() =>
      ndjsonResponse([
        { message: { role: 'assistant', content: '', tool_calls: [{ function: { name: 'search_artists', arguments: { tags: ['doom metal'] } } }] }, done: false },
        { message: { role: 'assistant', content: '' }, done: true, done_reason: 'stop', prompt_eval_count: 700, eval_count: 30 },
      ]),
    );
    const done = (await collect(createOllama({ fetch }).turn({ system: '', messages: [], tools }))).at(-1);
    expect(done).toMatchObject({
      stop: 'tool_use',
      message: { toolCalls: [{ id: 'call_1', name: 'search_artists', input: { tags: ['doom metal'] } }] },
    });
  });

  it('reports a cut-off answer and server errors', async () => {
    const cut = fakeFetch(() => ndjsonResponse([{ message: { content: 'Velvet' }, done: true, done_reason: 'length' }]));
    expect((await collect(createOllama({ fetch: cut.fetch }).turn({ system: '', messages: [], tools }))).at(-1)).toMatchObject({ stop: 'max_tokens' });

    const missing = fakeFetch(() => new Response('{"error":"model \\"nope\\" not found"}', { status: 404 }));
    await expect(collect(createOllama({ fetch: missing.fetch, model: 'nope' }).turn({ system: '', messages: [], tools }))).rejects.toThrow(
      /ollama 404: .*not found/,
    );

    const midStream = fakeFetch(() => ndjsonResponse([{ error: 'out of memory' }]));
    await expect(collect(createOllama({ fetch: midStream.fetch }).turn({ system: '', messages: [], tools }))).rejects.toThrow('ollama: out of memory');
  });
});
