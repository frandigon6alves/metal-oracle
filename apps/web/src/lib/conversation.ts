import type { AgentEvent, AgentMessage } from '@metal-oracle/agent';

/** What the server streams: the agent's events plus one `meta` event first. */
export type ServerEvent = AgentEvent | { type: 'meta'; provider: string; model: string };

export interface ToolRun {
  id: string;
  name: string;
  input: unknown;
  status: 'running' | 'ok' | 'error';
  ms?: number;
  result?: unknown;
}

export interface Turn {
  id: string;
  question: string;
  status: 'streaming' | 'done' | 'error' | 'stopped';
  /** Text of the model's latest step; the final answer once done. */
  text: string;
  tools: ToolRun[];
  /** The conversation as it was before this question, to retry it. */
  historyBefore: AgentMessage[];
  model?: string;
  stop?: Extract<AgentEvent, { type: 'done' }>['stop'];
  stats?: { ms: number; costUsd: number; steps: number };
  error?: string;
}

export interface Conversation {
  turns: Turn[];
  /** Everything the model has seen so far, sent back with the next question. */
  history: AgentMessage[];
}

export type Action =
  | { type: 'ask'; id: string; question: string }
  | { type: 'retry'; id: string }
  | { type: 'event'; id: string; event: ServerEvent }
  | { type: 'stopped'; id: string }
  | { type: 'failed'; id: string; message: string }
  | { type: 'reset' }
  | { type: 'restore'; state: Conversation };

export const emptyConversation: Conversation = { turns: [], history: [] };

export function reduce(state: Conversation, action: Action): Conversation {
  switch (action.type) {
    case 'ask':
      return {
        ...state,
        turns: [...state.turns, newTurn(action.id, action.question, state.history)],
      };
    case 'retry': {
      const last = state.turns.at(-1);
      if (!last) return state;
      return {
        turns: [...state.turns.slice(0, -1), newTurn(action.id, last.question, last.historyBefore)],
        history: last.historyBefore,
      };
    }
    case 'event':
      return applyEvent(state, action.id, action.event);
    case 'stopped':
      return updateTurn(state, action.id, (t) =>
        t.status === 'streaming' ? { ...t, status: 'stopped', tools: settleRunning(t.tools) } : t,
      );
    case 'failed':
      return updateTurn(state, action.id, (t) =>
        t.status === 'streaming' ? { ...t, status: 'error', error: action.message, tools: settleRunning(t.tools) } : t,
      );
    case 'reset':
      return emptyConversation;
    case 'restore':
      return action.state;
  }
}

function newTurn(id: string, question: string, historyBefore: AgentMessage[]): Turn {
  return { id, question, status: 'streaming', text: '', tools: [], historyBefore };
}

function applyEvent(state: Conversation, id: string, ev: ServerEvent): Conversation {
  if (ev.type === 'done') {
    const next = updateTurn(state, id, (t) => ({
      ...t,
      status: 'done',
      text: ev.answer,
      stop: ev.stop,
      stats: { ms: ev.ms, costUsd: ev.costUsd, steps: ev.steps },
    }));
    return { ...next, history: ev.messages };
  }
  return updateTurn(state, id, (t) => {
    switch (ev.type) {
      case 'meta':
        return { ...t, model: ev.model };
      case 'step':
        // Text before a tool call is the model thinking aloud; the answer is the last step's text.
        return { ...t, text: '' };
      case 'text':
        return { ...t, text: t.text + ev.delta };
      case 'tool_start':
        return { ...t, tools: [...t.tools, { id: ev.id, name: ev.name, input: ev.input, status: 'running' }] };
      case 'tool_end':
        return {
          ...t,
          tools: t.tools.map((r) => (r.id === ev.id && r.status === 'running' ? { ...r, status: ev.ok ? 'ok' : 'error', ms: ev.ms, result: ev.result } : r)),
        };
      case 'grounding':
        // The discarded answer is cleared by the next `step`.
        return t;
      case 'error':
        return { ...t, status: 'error', error: ev.message, tools: settleRunning(t.tools) };
    }
  });
}

function updateTurn(state: Conversation, id: string, fn: (t: Turn) => Turn): Conversation {
  return { ...state, turns: state.turns.map((t) => (t.id === id ? fn(t) : t)) };
}

function settleRunning(tools: ToolRun[]): ToolRun[] {
  return tools.map((r) => (r.status === 'running' ? { ...r, status: 'error' } : r));
}
