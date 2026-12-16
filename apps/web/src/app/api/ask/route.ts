import { runAgent, type AgentMessage } from '@metal-oracle/agent';
import { oracleProvider, oracleTools } from '@/server/oracle.ts';
import { askRequest, MAX_BODY_BYTES } from '@/server/request.ts';
import { sseEvent } from '@/lib/sse.ts';

export const dynamic = 'force-dynamic';

/** Keeps proxies from closing the stream while a slow model thinks. */
const PING_MS = 15_000;

export async function POST(req: Request): Promise<Response> {
  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) return Response.json({ error: 'request too large' }, { status: 413 });
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return Response.json({ error: 'invalid JSON' }, { status: 400 });
  }
  const parsed = askRequest.safeParse(json);
  if (!parsed.success) return Response.json({ error: 'invalid request' }, { status: 400 });
  const { question, history } = parsed.data;

  const provider = oracleProvider();
  const abort = new AbortController();
  req.signal.addEventListener('abort', () => abort.abort(), { once: true });

  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (chunk: string) => {
        if (!abort.signal.aborted) controller.enqueue(encoder.encode(chunk));
      };
      const ping = setInterval(() => send(': ping\n\n'), PING_MS);
      try {
        send(sseEvent({ type: 'meta', provider: provider.name, model: provider.model }));
        const events = runAgent({
          provider,
          tools: oracleTools(),
          question,
          history: history as AgentMessage[],
          signal: abort.signal,
        });
        for await (const event of events) send(sseEvent(event));
      } finally {
        clearInterval(ping);
        if (!abort.signal.aborted) controller.close();
      }
    },
    cancel() {
      abort.abort();
    },
  });

  return new Response(body, {
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-store',
      'x-accel-buffering': 'no',
    },
  });
}
