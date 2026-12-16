/** Provider-neutral conversation model. Each provider converts it to its own wire format. */

export interface ToolCall {
  id: string;
  name: string;
  input: unknown;
}

export interface ToolResult {
  id: string;
  name: string;
  ok: boolean;
  /** JSON text the model reads. */
  content: string;
}

export type AgentMessage =
  | { role: 'user'; content: string }
  | {
      role: 'assistant';
      text: string;
      toolCalls: ToolCall[];
      /**
       * The provider's own copy of this turn (for Claude: every content block, thinking included).
       * Sent back unchanged when the same provider continues the conversation.
       */
      native?: { provider: string; content: unknown };
    }
  | { role: 'tool'; results: ToolResult[] };

export type AssistantMessage = Extract<AgentMessage, { role: 'assistant' }>;

export interface ToolSchema {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface Usage {
  /** Uncached input tokens. */
  inputTokens: number;
  outputTokens: number;
  /** Input served from the prompt cache (billed at 0.1x). */
  cacheReadTokens?: number;
  /** Input written to the prompt cache (billed at 1.25x). */
  cacheWriteTokens?: number;
}

export type StopReason = 'end' | 'tool_use' | 'max_tokens' | 'refusal';

export type ProviderEvent =
  | { type: 'text'; delta: string }
  | { type: 'done'; message: AssistantMessage; usage: Usage; stop: StopReason };

export interface TurnRequest {
  system: string;
  messages: AgentMessage[];
  tools: ToolSchema[];
  signal?: AbortSignal | undefined;
}

export interface Provider {
  /** Short id, e.g. "ollama" or "anthropic". */
  name: string;
  model: string;
  /** USD per million tokens; zero for local models. */
  price: { input: number; output: number };
  /** One model turn. Streams text, then ends with exactly one `done` event. */
  turn(req: TurnRequest): AsyncIterable<ProviderEvent>;
}
