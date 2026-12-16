import { runTool, toolSchemas, type ToolContext } from '@metal-oracle/core';
import { systemPrompt } from './prompt.ts';
import type { AgentMessage, AssistantMessage, Provider, StopReason, ToolResult, Usage } from './types.ts';

export type AgentEvent =
  | { type: 'step'; step: number }
  | { type: 'text'; delta: string }
  | { type: 'tool_start'; id: string; name: string; input: unknown }
  | { type: 'tool_end'; id: string; name: string; ok: boolean; ms: number; result: unknown }
  /** An answer was thrown away because it was not grounded in tool results; the model tries again. */
  | { type: 'grounding'; reason: string }
  | {
      type: 'done';
      answer: string;
      stop: StopReason | 'max_steps';
      steps: number;
      usage: Required<Usage>;
      costUsd: number;
      ms: number;
      /** The whole conversation, to continue it with a follow-up question. */
      messages: AgentMessage[];
    }
  | { type: 'error'; message: string };

export interface AgentOptions {
  provider: Provider;
  tools: ToolContext;
  question: string;
  /** Earlier turns of the same conversation. */
  history?: AgentMessage[];
  /** Model turns at most; each turn may call several tools. */
  maxSteps?: number;
  /** Longest tool result the model reads, in characters. */
  maxToolResultChars?: number;
  signal?: AbortSignal;
  now?: () => number;
  today?: Date;
}

/**
 * Runs the question through the model until it answers without calling a tool.
 * Never throws: failures end the stream with an `error` event.
 */
export async function* runAgent(opts: AgentOptions): AsyncGenerator<AgentEvent> {
  const { provider, tools, signal } = opts;
  const maxSteps = opts.maxSteps ?? 6;
  const maxChars = opts.maxToolResultChars ?? 16_000;
  const now = opts.now ?? Date.now;
  const started = now();
  const system = systemPrompt(opts.today);
  const schemas = toolSchemas() as { name: string; description: string; inputSchema: Record<string, unknown> }[];
  const messages: AgentMessage[] = [...(opts.history ?? []), { role: 'user', content: opts.question }];
  const usage: Required<Usage> = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };

  const done = (answer: string, stop: StopReason | 'max_steps', steps: number): AgentEvent => ({
    type: 'done',
    answer,
    stop,
    steps,
    usage: { ...usage },
    costUsd: costOf(usage, provider.price),
    ms: now() - started,
    messages,
  });

  let corrected = false;
  try {
    for (let step = 1; step <= maxSteps; step++) {
      if (signal?.aborted) throw new Error('aborted');
      yield { type: 'step', step };

      let reply: { message: AssistantMessage; stop: StopReason } | undefined;
      for await (const ev of provider.turn({ system, messages, tools: schemas, signal })) {
        if (ev.type === 'text') {
          yield ev;
        } else {
          usage.inputTokens += ev.usage.inputTokens;
          usage.outputTokens += ev.usage.outputTokens;
          usage.cacheReadTokens += ev.usage.cacheReadTokens ?? 0;
          usage.cacheWriteTokens += ev.usage.cacheWriteTokens ?? 0;
          reply = { message: ev.message, stop: ev.stop };
        }
      }
      if (!reply) throw new Error(`${provider.name} ended the turn without a reply`);
      messages.push(reply.message);

      // Never run tools from a turn that was cut off or refused: their input may be incomplete.
      if (reply.stop !== 'tool_use' || reply.message.toolCalls.length === 0) {
        // One correction per question: small models answer famous-band questions from memory.
        const problem = reply.stop === 'end' && !corrected && step < maxSteps ? ungrounded(reply.message.text, messages) : null;
        if (problem) {
          corrected = true;
          yield { type: 'grounding', reason: problem.reason };
          messages.push({ role: 'user', content: problem.instruction });
          continue;
        }
        yield done(reply.message.text, reply.stop === 'tool_use' ? 'end' : reply.stop, step);
        return;
      }

      const results: ToolResult[] = [];
      for (const call of reply.message.toolCalls) {
        if (signal?.aborted) throw new Error('aborted');
        yield { type: 'tool_start', id: call.id, name: call.name, input: call.input };
        const t0 = now();
        const { ok, result } = await runTool(call.name, call.input, tools);
        yield { type: 'tool_end', id: call.id, name: call.name, ok, ms: now() - t0, result };
        results.push({ id: call.id, name: call.name, ok, content: clip(JSON.stringify(result), maxChars) });
      }
      messages.push({ role: 'tool', results });
    }
    const last = messages.findLast((m): m is AssistantMessage => m.role === 'assistant');
    yield done(last?.text ?? '', 'max_steps', maxSteps);
  } catch (e) {
    yield { type: 'error', message: e instanceof Error ? e.message : String(e) };
  }
}

const SOURCE_LINK = /https?:\/\/(?:www\.)?(?:musicbrainz\.org|setlist\.fm)\/[^\s)\]>"'`]*/gi;

/**
 * Checks an answer against the conversation in code, so no model has to be trusted to follow the
 * prompt: an answer with no tool result behind it, or a source link that no tool returned, is not grounded.
 */
export function ungrounded(answer: string, messages: AgentMessage[]): { reason: string; instruction: string } | null {
  const results = messages.flatMap((m) => (m.role === 'tool' ? m.results.map((r) => r.content) : []));
  if (results.length === 0) {
    return {
      reason: 'answered without calling a tool',
      instruction:
        'Your previous answer was not shown to the user: you called no tool, so nothing in it comes from the data. ' +
        'Call the tools you need now and answer only from their results. If no tool can answer this, say so in one sentence.',
    };
  }
  const invented = [...new Set([...answer.matchAll(SOURCE_LINK)].map((m) => m[0].replace(/[.,;:!?]+$/, '')))].filter(
    (url) => !results.some((r) => r.includes(url)),
  );
  if (invented.length === 0) return null;
  return {
    reason: `cited ${invented.length} link(s) no tool returned`,
    instruction:
      `Your previous answer was not shown to the user: these links are not in any tool result: ${invented.join(', ')}. ` +
      'Answer again using only facts and links from the tool results, and call tools if you need more.',
  };
}

export function costOf(u: Required<Usage>, price: Provider['price']): number {
  const input = u.inputTokens + u.cacheReadTokens * 0.1 + u.cacheWriteTokens * 1.25;
  return (input * price.input + u.outputTokens * price.output) / 1_000_000;
}

function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max)}\n[truncated: ${text.length - max} more characters. Narrow the search to see the rest.]`;
}
