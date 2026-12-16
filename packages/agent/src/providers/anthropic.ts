import Anthropic from '@anthropic-ai/sdk';
import type { AgentMessage, Provider, ProviderEvent, StopReason, ToolCall, TurnRequest } from '../types.ts';

type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

export interface AnthropicOptions {
  model?: string;
  /** Thinking depth and token spend. */
  effort?: Effort;
  /** Defaults to `new Anthropic()`: ANTHROPIC_API_KEY or an `ant auth login` profile. */
  client?: Anthropic;
}

/** USD per million tokens, from the published price list. */
const PRICES: Record<string, { input: number; output: number }> = {
  'claude-opus-5-5': { input: 4, output: 20 },
  'claude-sonnet-5-5': { input: 2, output: 10 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5 },
};

const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

/**
 * Claude through the Messages API, streamed. Thinking blocks and fallback blocks are kept in the
 * assistant message's `native` copy and sent back unchanged, as the API requires.
 */
export function createAnthropic(opts: AnthropicOptions = {}): Provider {
  const model = opts.model ?? 'claude-opus-5-5';
  const client = opts.client ?? new Anthropic();
  const price = PRICES[model] ?? { input: 0, output: 0 };

  return {
    name: 'anthropic',
    model,
    price,
    async *turn(req: TurnRequest): AsyncGenerator<ProviderEvent> {
      const tools: Anthropic.Beta.BetaTool[] = req.tools.map((t) => ({
        name: t.name,
        description: t.description,
        input_schema: t.inputSchema as Anthropic.Beta.BetaTool.InputSchema,
        // Inputs stream as generated; runTool validates every input before it runs.
        eager_input_streaming: true,
      }));

      // A dropped connection or an input the SDK cannot parse is retried; API errors are not.
      for (let attempt = 0; ; attempt++) {
        try {
          const stream = client.beta.messages.stream(
            {
              model,
              max_tokens: 64_000,
              betas: [FALLBACK_BETA],
              // On a safety decline, the API re-runs the turn on Anthropic's recommended fallback model.
              fallbacks: 'default',
              thinking: { type: 'adaptive' },
              output_config: { effort: opts.effort ?? 'medium' },
              cache_control: { type: 'ephemeral' },
              system: req.system,
              tools,
              messages: toAnthropic(req.messages),
            },
            req.signal ? { signal: req.signal } : undefined,
          );
          for await (const event of stream) {
            if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
              yield { type: 'text', delta: event.delta.text };
            }
          }
          const msg = await stream.finalMessage();

          const text = msg.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
          const toolCalls: ToolCall[] = msg.content.flatMap((b) =>
            b.type === 'tool_use' ? [{ id: b.id, name: b.name, input: b.input }] : [],
          );
          const u = msg.usage;
          yield {
            type: 'done',
            message: { role: 'assistant', text, toolCalls, native: { provider: 'anthropic', content: msg.content } },
            usage: {
              inputTokens: u.input_tokens,
              outputTokens: u.output_tokens,
              cacheReadTokens: u.cache_read_input_tokens ?? 0,
              cacheWriteTokens: u.cache_creation_input_tokens ?? 0,
            },
            stop: stopOf(msg.stop_reason),
          };
          return;
        } catch (e) {
          if (e instanceof Anthropic.APIError || req.signal?.aborted || attempt >= 2) throw e;
        }
      }
    },
  };
}

function stopOf(reason: Anthropic.Beta.BetaStopReason | null): StopReason {
  switch (reason) {
    case 'tool_use':
      return 'tool_use';
    case 'max_tokens':
      return 'max_tokens';
    case 'refusal':
      return 'refusal';
    default:
      return 'end';
  }
}

function toAnthropic(messages: AgentMessage[]): Anthropic.Beta.BetaMessageParam[] {
  return messages.map((m): Anthropic.Beta.BetaMessageParam => {
    if (m.role === 'user') return { role: 'user', content: m.content };
    if (m.role === 'assistant') {
      if (m.native?.provider === 'anthropic') {
        return { role: 'assistant', content: m.native.content as Anthropic.Beta.BetaContentBlockParam[] };
      }
      // A turn written by another provider: rebuild it from the neutral copy.
      const content: Anthropic.Beta.BetaContentBlockParam[] = [];
      if (m.text) content.push({ type: 'text', text: m.text });
      for (const c of m.toolCalls) content.push({ type: 'tool_use', id: c.id, name: c.name, input: c.input });
      return { role: 'assistant', content };
    }
    return {
      role: 'user',
      content: m.results.map((r) => ({ type: 'tool_result', tool_use_id: r.id, content: r.content, is_error: !r.ok })),
    };
  });
}
