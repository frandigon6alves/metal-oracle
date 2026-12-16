import Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it } from 'vitest';
import { createAnthropic } from '../src/providers/anthropic.ts';
import type { AgentMessage } from '../src/types.ts';
import { collect } from './helpers.ts';

type Params = Record<string, unknown> & { messages: { role: string; content: unknown }[]; tools: Record<string, unknown>[] };

/** Just enough of the SDK client: `beta.messages.stream` with events and `finalMessage()`. */
function fakeClient(turns: (() => { events: unknown[]; final: unknown })[]) {
  const params: Params[] = [];
  const client = {
    beta: {
      messages: {
        stream(p: Params) {
          params.push(structuredClone(p));
          const turn = turns.shift();
          if (!turn) throw new Error('no turn left');
          const { events, final } = turn();
          return {
            async *[Symbol.asyncIterator]() {
              yield* events;
            },
            finalMessage: async () => final,
          };
        },
      },
    },
  };
  return { client: client as unknown as Anthropic, params };
}

const textDelta = (text: string) => ({ type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text } });
const usage = { input_tokens: 120, output_tokens: 40, cache_read_input_tokens: 2000, cache_creation_input_tokens: 0 };
const thinking = { type: 'thinking', thinking: '', signature: 'sig' };
const toolUse = { type: 'tool_use', id: 'toolu_1', name: 'search_artists', input: { country: 'BR' } };
const tools = [{ name: 'search_artists', description: 'Find bands', inputSchema: { type: 'object', properties: {} } }];

describe('createAnthropic', () => {
  it('sends the request with fallbacks, adaptive thinking and eager tool input', async () => {
    const { client, params } = fakeClient([
      () => ({ events: [], final: { content: [thinking, toolUse], stop_reason: 'tool_use', usage } }),
    ]);
    const events = await collect(createAnthropic({ client }).turn({ system: 'rules', messages: [{ role: 'user', content: 'hi' }], tools }));

    expect(params[0]).toMatchObject({
      model: 'claude-opus-5-5',
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      thinking: { type: 'adaptive' },
      output_config: { effort: 'medium' },
      cache_control: { type: 'ephemeral' },
      system: 'rules',
      messages: [{ role: 'user', content: 'hi' }],
    });
    expect(params[0]!.tools[0]).toEqual({ name: 'search_artists', description: 'Find bands', input_schema: { type: 'object', properties: {} }, eager_input_streaming: true });
    expect(events.at(-1)).toEqual({
      type: 'done',
      message: { role: 'assistant', text: '', toolCalls: [{ id: 'toolu_1', name: 'search_artists', input: { country: 'BR' } }], native: { provider: 'anthropic', content: [thinking, toolUse] } },
      usage: { inputTokens: 120, outputTokens: 40, cacheReadTokens: 2000, cacheWriteTokens: 0 },
      stop: 'tool_use',
    });
  });

  it('streams text and sends its own turns back unchanged, thinking included', async () => {
    const { client, params } = fakeClient([
      () => ({ events: [textDelta('Velvet '), textDelta('Pyre.')], final: { content: [thinking, { type: 'text', text: 'Velvet Pyre.' }], stop_reason: 'end_turn', usage } }),
    ]);
    const history: AgentMessage[] = [
      { role: 'user', content: 'doom from Brazil?' },
      { role: 'assistant', text: '', toolCalls: [], native: { provider: 'anthropic', content: [thinking, toolUse] } },
      { role: 'tool', results: [{ id: 'toolu_1', name: 'search_artists', ok: false, content: '{"error":"invalid input"}' }] },
      // A turn another provider wrote: rebuilt from the neutral fields.
      { role: 'assistant', text: 'Let me check.', toolCalls: [{ id: 'call_1', name: 'get_artist', input: { mbid: 'x' } }] },
    ];
    const events = await collect(createAnthropic({ client }).turn({ system: '', messages: history, tools }));

    expect(events.slice(0, 2)).toEqual([{ type: 'text', delta: 'Velvet ' }, { type: 'text', delta: 'Pyre.' }]);
    expect(events.at(-1)).toMatchObject({ stop: 'end', message: { text: 'Velvet Pyre.' } });
    expect(params[0]!.messages.slice(1)).toEqual([
      { role: 'assistant', content: [thinking, toolUse] },
      { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_1', content: '{"error":"invalid input"}', is_error: true }] },
      {
        role: 'assistant',
        content: [
          { type: 'text', text: 'Let me check.' },
          { type: 'tool_use', id: 'call_1', name: 'get_artist', input: { mbid: 'x' } },
        ],
      },
    ]);
  });

  it('maps refusals and retries a dropped stream, but not API errors', async () => {
    const refusal = fakeClient([() => ({ events: [], final: { content: [], stop_reason: 'refusal', usage } })]);
    expect((await collect(createAnthropic({ client: refusal.client }).turn({ system: '', messages: [], tools }))).at(-1)).toMatchObject({ stop: 'refusal' });

    const flaky = fakeClient([
      () => {
        throw new Error('socket hang up');
      },
      () => ({ events: [], final: { content: [{ type: 'text', text: 'ok' }], stop_reason: 'end_turn', usage } }),
    ]);
    expect((await collect(createAnthropic({ client: flaky.client }).turn({ system: '', messages: [], tools }))).at(-1)).toMatchObject({ message: { text: 'ok' } });
    expect(flaky.params).toHaveLength(2);

    const denied = fakeClient([
      () => {
        throw new Anthropic.AuthenticationError(401, undefined, 'invalid x-api-key', new Headers());
      },
    ]);
    await expect(collect(createAnthropic({ client: denied.client }).turn({ system: '', messages: [], tools }))).rejects.toBeInstanceOf(Anthropic.AuthenticationError);
    expect(denied.params).toHaveLength(1);
  });
});
