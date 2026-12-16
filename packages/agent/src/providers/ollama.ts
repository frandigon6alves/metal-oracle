import type { AgentMessage, Provider, ProviderEvent, ToolCall, TurnRequest } from '../types.ts';

export interface OllamaOptions {
  model?: string;
  host?: string;
  /** Let thinking models (qwen3, deepseek-r1) reason before answering. Slower, sometimes better tool choice. */
  think?: boolean;
  /** Context window in tokens. Ollama's default is too small for tool schemas plus results. */
  numCtx?: number;
  fetch?: typeof fetch;
}

interface OllamaToolCall {
  id?: string;
  function: { name: string; arguments: unknown };
}

interface OllamaChunk {
  message?: { content?: string; tool_calls?: OllamaToolCall[] };
  done?: boolean;
  done_reason?: string;
  prompt_eval_count?: number;
  eval_count?: number;
  error?: string;
}

/** A local model served by Ollama (https://ollama.com). Free, private, no key. */
export function createOllama(opts: OllamaOptions = {}): Provider {
  const model = opts.model ?? 'qwen3:8b';
  const host = (opts.host ?? 'http://127.0.0.1:11434').replace(/\/$/, '');
  const doFetch = opts.fetch ?? fetch;

  return {
    name: 'ollama',
    model,
    price: { input: 0, output: 0 },
    async *turn(req: TurnRequest): AsyncGenerator<ProviderEvent> {
      const res = await doFetch(`${host}/api/chat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          model,
          stream: true,
          think: opts.think ?? false,
          options: { num_ctx: opts.numCtx ?? 16_384, temperature: 0 },
          messages: toOllama(req.system, req.messages),
          tools: req.tools.map((t) => ({
            type: 'function',
            function: { name: t.name, description: t.description, parameters: t.inputSchema },
          })),
        }),
        ...(req.signal ? { signal: req.signal } : {}),
      });
      if (!res.ok || !res.body) {
        throw new Error(`ollama ${res.status}: ${(await res.text().catch(() => '')).slice(0, 300)}`);
      }

      let text = '';
      const calls: ToolCall[] = [];
      let last: OllamaChunk = {};
      for await (const chunk of ndjson(res.body)) {
        if (chunk.error) throw new Error(`ollama: ${chunk.error}`);
        const delta = chunk.message?.content ?? '';
        if (delta) {
          text += delta;
          yield { type: 'text', delta };
        }
        for (const c of chunk.message?.tool_calls ?? []) {
          calls.push({ id: c.id ?? `call_${calls.length + 1}`, name: c.function.name, input: c.function.arguments });
        }
        if (chunk.done) last = chunk;
      }

      yield {
        type: 'done',
        message: { role: 'assistant', text, toolCalls: calls },
        usage: { inputTokens: last.prompt_eval_count ?? 0, outputTokens: last.eval_count ?? 0 },
        stop: calls.length > 0 ? 'tool_use' : last.done_reason === 'length' ? 'max_tokens' : 'end',
      };
    },
  };
}

function toOllama(system: string, messages: AgentMessage[]): unknown[] {
  const out: unknown[] = [{ role: 'system', content: system }];
  for (const m of messages) {
    if (m.role === 'user') out.push({ role: 'user', content: m.content });
    else if (m.role === 'assistant') {
      out.push({
        role: 'assistant',
        content: m.text,
        ...(m.toolCalls.length ? { tool_calls: m.toolCalls.map((c) => ({ function: { name: c.name, arguments: c.input } })) } : {}),
      });
    } else {
      for (const r of m.results) out.push({ role: 'tool', tool_name: r.name, content: r.content });
    }
  }
  return out;
}

async function* ndjson(body: ReadableStream<Uint8Array>): AsyncGenerator<OllamaChunk> {
  const decoder = new TextDecoder();
  let buffer = '';
  for await (const bytes of body) {
    buffer += decoder.decode(bytes, { stream: true });
    let nl: number;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (line) yield JSON.parse(line) as OllamaChunk;
    }
  }
  const rest = (buffer + decoder.decode()).trim();
  if (rest) yield JSON.parse(rest) as OllamaChunk;
}
