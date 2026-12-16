import { z } from 'zod';

const toolCall = z.object({ id: z.string().max(200), name: z.string().max(100), input: z.unknown() });

const message = z.discriminatedUnion('role', [
  z.object({ role: z.literal('user'), content: z.string().max(2_000) }),
  z.object({
    role: z.literal('assistant'),
    text: z.string().max(40_000),
    toolCalls: z.array(toolCall).max(20),
    native: z.object({ provider: z.string(), content: z.unknown() }).optional(),
  }),
  z.object({
    role: z.literal('tool'),
    results: z.array(z.object({ id: z.string().max(200), name: z.string().max(100), ok: z.boolean(), content: z.string().max(40_000) })).max(20),
  }),
]);

/** A question plus the conversation so far, as the browser sends it back. */
export const askRequest = z.object({
  question: z.string().trim().min(2).max(500),
  history: z.array(message).max(60).default([]),
});

/** Bigger bodies are refused before parsing. */
export const MAX_BODY_BYTES = 400_000;
