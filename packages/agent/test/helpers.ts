import type { ToolContext } from '@metal-oracle/core';
import type { AgentMessage, AssistantMessage, Provider, ProviderEvent, StopReason, ToolCall, TurnRequest } from '../src/types.ts';

export interface ScriptedTurn {
  text?: string;
  toolCalls?: ToolCall[];
  stop?: StopReason;
  usage?: { inputTokens: number; outputTokens: number };
}

/** A provider that plays back scripted turns and records every request it got. */
export function scriptedProvider(turns: ScriptedTurn[], price = { input: 0, output: 0 }) {
  const requests: TurnRequest[] = [];
  const queue = [...turns];
  const provider: Provider = {
    name: 'scripted',
    model: 'test',
    price,
    async *turn(req): AsyncGenerator<ProviderEvent> {
      requests.push({ ...req, messages: structuredClone(req.messages) as AgentMessage[] });
      const t = queue.shift();
      if (!t) throw new Error('no scripted turn left');
      for (const word of (t.text ?? '').split(/(?<= )/)) if (word) yield { type: 'text', delta: word };
      const message: AssistantMessage = { role: 'assistant', text: t.text ?? '', toolCalls: t.toolCalls ?? [] };
      yield {
        type: 'done',
        message,
        usage: t.usage ?? { inputTokens: 10, outputTokens: 5 },
        stop: t.stop ?? (message.toolCalls.length ? 'tool_use' : 'end'),
      };
    },
  };
  return { provider, requests };
}

/** Tool context whose MusicBrainz search returns one band and records the queries. */
export function fakeTools() {
  const searches: unknown[] = [];
  const ctx = {
    musicbrainz: {
      async searchArtists(q: unknown) {
        searches.push(q);
        return {
          total: 1,
          artists: [
            {
              mbid: '00000000-0000-4000-8000-000000000001',
              name: 'Velvet Pyre',
              type: 'Group',
              country: 'BR',
              area: 'Brazil',
              formedIn: 'Curitiba',
              formed: '2016',
              disbanded: null,
              disambiguation: null,
              tags: ['doom metal'],
              source: 'https://musicbrainz.org/artist/00000000-0000-4000-8000-000000000001',
            },
          ],
        };
      },
      async getArtist() {
        throw new Error('not used');
      },
    },
    setlistfm: {
      async searchSetlists() {
        throw new Error('upstream down');
      },
      async getSetlist() {
        throw new Error('not used');
      },
    },
  };
  return { ctx: ctx as unknown as ToolContext, searches };
}

export async function collect<T>(it: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const x of it) out.push(x);
  return out;
}
