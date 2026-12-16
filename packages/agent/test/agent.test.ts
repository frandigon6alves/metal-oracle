import { describe, expect, it } from 'vitest';
import { runAgent, type AgentEvent } from '../src/agent.ts';
import { collect, fakeTools, scriptedProvider } from './helpers.ts';

const search = { id: 'c1', name: 'search_artists', input: { tags: ['doom metal'], country: 'BR' } };
const today = new Date('2026-12-16T10:00:00Z');

function done(events: AgentEvent[]) {
  const d = events.at(-1);
  if (d?.type !== 'done') throw new Error(`expected done, got ${JSON.stringify(d)}`);
  return d;
}

describe('runAgent', () => {
  it('runs the tool the model asks for, feeds the result back and returns the answer', async () => {
    const { provider, requests } = scriptedProvider(
      [{ toolCalls: [search], usage: { inputTokens: 1000, outputTokens: 50 } }, { text: 'Velvet Pyre (2016).', usage: { inputTokens: 1500, outputTokens: 20 } }],
      { input: 4, output: 20 },
    );
    const { ctx, searches } = fakeTools();
    let t = 0;
    const events = await collect(runAgent({ provider, tools: ctx, question: 'doom from Brazil?', today, now: () => (t += 10) }));

    expect(events.map((e) => e.type)).toEqual(['step', 'tool_start', 'tool_end', 'step', 'text', 'text', 'text', 'done']);
    expect(searches).toEqual([{ tags: ['doom metal'], country: 'BR', limit: 15 }]);

    const second = requests[1]!;
    const toolMsg = second.messages.at(-1);
    expect(toolMsg?.role).toBe('tool');
    expect(toolMsg?.role === 'tool' && JSON.parse(toolMsg.results[0]!.content).artists[0].name).toBe('Velvet Pyre');
    expect(second.system).toContain('Today is 2026-12-16.');
    expect(second.tools.map((x) => x.name)).toEqual(['search_artists', 'get_artist', 'search_setlists', 'get_setlist']);

    const d = done(events);
    expect(d).toMatchObject({ answer: 'Velvet Pyre (2016).', stop: 'end', steps: 2 });
    expect(d.usage).toEqual({ inputTokens: 2500, outputTokens: 70, cacheReadTokens: 0, cacheWriteTokens: 0 });
    expect(d.costUsd).toBeCloseTo((2500 * 4 + 70 * 20) / 1e6, 10);
    expect(d.messages.map((m) => m.role)).toEqual(['user', 'assistant', 'tool', 'assistant']);
  });

  it('hands tool errors back to the model instead of failing', async () => {
    const bad = { id: 'c1', name: 'search_artists', input: { country: 'Brazil' } };
    const down = { id: 'c2', name: 'search_setlists', input: { artistName: 'Velvet Pyre' } };
    const { provider, requests } = scriptedProvider([{ toolCalls: [bad, down] }, { text: 'Could not reach setlist.fm.' }]);
    const events = await collect(runAgent({ provider, tools: fakeTools().ctx, question: 'q', today }));

    const ends = events.filter((e) => e.type === 'tool_end');
    expect(ends.map((e) => e.type === 'tool_end' && e.ok)).toEqual([false, false]);
    const results = requests[1]!.messages.at(-1);
    expect(results?.role === 'tool' && results.results.map((r) => JSON.parse(r.content).error)).toEqual(['invalid input', 'upstream down']);
    expect(done(events).stop).toBe('end');
  });

  it('never runs tools from a turn cut off at max_tokens', async () => {
    const { provider } = scriptedProvider([{ toolCalls: [search], stop: 'max_tokens' }]);
    const { ctx, searches } = fakeTools();
    const events = await collect(runAgent({ provider, tools: ctx, question: 'q', today }));
    expect(searches).toEqual([]);
    expect(done(events).stop).toBe('max_tokens');
  });

  it('stops after maxSteps turns', async () => {
    const { provider } = scriptedProvider([{ text: 'looking ', toolCalls: [search] }, { text: 'still looking', toolCalls: [search] }]);
    const events = await collect(runAgent({ provider, tools: fakeTools().ctx, question: 'q', maxSteps: 2, today }));
    expect(done(events)).toMatchObject({ stop: 'max_steps', steps: 2, answer: 'still looking' });
  });

  it('continues an earlier conversation', async () => {
    const { provider, requests } = scriptedProvider([{ text: 'Sure.' }]);
    const history = [
      { role: 'user' as const, content: 'first' },
      { role: 'assistant' as const, text: 'answer', toolCalls: [] },
    ];
    await collect(runAgent({ provider, tools: fakeTools().ctx, question: 'second', history, today }));
    expect(requests[0]!.messages).toEqual([...history, { role: 'user', content: 'second' }]);
  });

  it('clips long tool results and tells the model', async () => {
    const { provider, requests } = scriptedProvider([{ toolCalls: [search] }, { text: 'ok' }]);
    await collect(runAgent({ provider, tools: fakeTools().ctx, question: 'q', maxToolResultChars: 40, today }));
    const msg = requests[1]!.messages.at(-1);
    const content = msg?.role === 'tool' ? msg.results[0]!.content : '';
    expect(content.startsWith('{"total":1,"note":"Official sites')).toBe(true);
    expect(content).toMatch(/\[truncated: \d+ more characters/);
  });

  it('ends with an error event when the provider fails or the user aborts', async () => {
    const { provider } = scriptedProvider([]);
    expect((await collect(runAgent({ provider, tools: fakeTools().ctx, question: 'q', today }))).at(-1)).toEqual({
      type: 'error',
      message: 'no scripted turn left',
    });

    const ac = new AbortController();
    ac.abort();
    const aborted = await collect(runAgent({ provider, tools: fakeTools().ctx, question: 'q', signal: ac.signal, today }));
    expect(aborted).toEqual([{ type: 'error', message: 'aborted' }]);
  });
});

describe('grounding guard', () => {
  const link = 'https://musicbrainz.org/artist/00000000-0000-4000-8000-000000000001';

  it('discards an answer given without any tool call and makes the model use its tools', async () => {
    const { provider, requests } = scriptedProvider([
      { text: 'Sepultura formed in Brasília in 1984.' },
      { toolCalls: [search] },
      { text: `Velvet Pyre (2016) ${link}` },
    ]);
    const events = await collect(runAgent({ provider, tools: fakeTools().ctx, question: 'doom from Brazil?', today }));

    expect(events.filter((e) => e.type === 'grounding')).toEqual([{ type: 'grounding', reason: 'answered without calling a tool' }]);
    const nudge = requests[1]!.messages.at(-1);
    expect(nudge?.role === 'user' && nudge.content).toContain('called no tool');
    expect(done(events)).toMatchObject({ answer: `Velvet Pyre (2016) ${link}`, stop: 'end', steps: 3 });
  });

  it('discards an answer citing a source link that no tool returned', async () => {
    const fake = 'https://musicbrainz.org/artist/5844544-3f8d-4d6e';
    const { provider, requests } = scriptedProvider([
      { toolCalls: [search] },
      { text: `Velvet Pyre ${link}. Also Sepultura (${fake}).` },
      { text: `Velvet Pyre ${link}.` },
    ]);
    const events = await collect(runAgent({ provider, tools: fakeTools().ctx, question: 'doom from Brazil?', today }));

    expect(events.find((e) => e.type === 'grounding')).toEqual({ type: 'grounding', reason: 'cited 1 link(s) no tool returned' });
    const nudge = requests[2]!.messages.at(-1);
    expect(nudge?.role === 'user' && nudge.content).toContain(fake);
    expect(nudge?.role === 'user' && nudge.content).not.toContain(link);
    expect(done(events).answer).toBe(`Velvet Pyre ${link}.`);
  });

  it('corrects once, then accepts the answer', async () => {
    const { provider } = scriptedProvider([{ text: 'Hello!' }, { text: 'Hello! Ask me about a band.' }]);
    const events = await collect(runAgent({ provider, tools: fakeTools().ctx, question: 'hi', today }));
    expect(events.filter((e) => e.type === 'grounding')).toHaveLength(1);
    expect(done(events)).toMatchObject({ answer: 'Hello! Ask me about a band.', steps: 2 });
  });
});
