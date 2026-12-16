import type { z } from 'zod';

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export class UpstreamError extends Error {
  readonly source: string;
  readonly status: number;

  constructor(source: string, status: number, message: string) {
    super(`${source}: ${message}`);
    this.name = 'UpstreamError';
    this.source = source;
    this.status = status;
  }
}

export interface HttpClientOptions {
  /** Short name used in errors and logs, e.g. "musicbrainz". */
  source: string;
  baseUrl: string;
  headers: Record<string, string>;
  /** Minimum time between two requests to this host. */
  minIntervalMs: number;
  /** Retries for 429, 503 and network errors. */
  retries?: number;
  /** First wait before a retry, doubled on each attempt. */
  backoffMs?: number;
  timeoutMs?: number;
  cacheTtlMs?: number;
  cacheMaxEntries?: number;
  fetch?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

type Params = Record<string, string | number | undefined>;

const RETRYABLE = new Set([429, 502, 503, 504]);

/**
 * JSON client for one upstream API: requests go out one at a time, spaced by `minIntervalMs`
 * (MusicBrainz allows 1/s, setlist.fm about 2/s), with retries on throttling and a small TTL cache.
 */
export function createHttpClient(opts: HttpClientOptions) {
  const doFetch = opts.fetch ?? globalThis.fetch;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = opts.now ?? Date.now;
  const retries = opts.retries ?? 3;
  const backoffMs = opts.backoffMs ?? 500;
  const timeoutMs = opts.timeoutMs ?? 10_000;
  const ttl = opts.cacheTtlMs ?? 10 * 60_000;
  const maxEntries = opts.cacheMaxEntries ?? 500;

  const cache = new Map<string, { at: number; value: unknown }>();
  let queue: Promise<unknown> = Promise.resolve();
  let lastRequestAt = -Infinity;

  function url(path: string, params: Params): string {
    const u = new URL(path.replace(/^\//, ''), opts.baseUrl.endsWith('/') ? opts.baseUrl : `${opts.baseUrl}/`);
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') u.searchParams.set(k, String(v));
    return u.toString();
  }

  /** Runs `task` after every earlier request, at least `minIntervalMs` after the previous one started. */
  function schedule<T>(task: () => Promise<T>): Promise<T> {
    const run = queue.then(async () => {
      const wait = lastRequestAt + opts.minIntervalMs - now();
      if (wait > 0) await sleep(wait);
      lastRequestAt = now();
      return task();
    });
    queue = run.catch(() => undefined);
    return run;
  }

  async function attempt(target: string): Promise<{ status: number; body: unknown; retryAfterMs?: number }> {
    const res = await doFetch(target, { headers: opts.headers, signal: AbortSignal.timeout(timeoutMs) });
    const text = await res.text();
    let body: unknown = text;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      // keep the raw text for the error message
    }
    const ra = Number(res.headers.get('retry-after'));
    return { status: res.status, body, ...(Number.isFinite(ra) && ra > 0 ? { retryAfterMs: ra * 1000 } : {}) };
  }

  /**
   * GET a JSON resource and validate it. Returns `null` for 404 when `notFoundAsNull` is set
   * (setlist.fm answers a search with no results with 404).
   */
  async function getJson<S extends z.ZodType>(
    path: string,
    params: Params,
    schema: S,
    { notFoundAsNull = false } = {},
  ): Promise<z.infer<S> | null> {
    const target = url(path, params);
    const hit = cache.get(target);
    if (hit && now() - hit.at < ttl) return hit.value as z.infer<S>;

    let lastError: unknown;
    for (let i = 0; i <= retries; i++) {
      let r: Awaited<ReturnType<typeof attempt>>;
      try {
        r = await schedule(() => attempt(target));
      } catch (e) {
        lastError = e;
        if (i < retries) await sleep(backoffMs * 2 ** i);
        continue;
      }
      if (r.status === 404 && notFoundAsNull) return null;
      if (RETRYABLE.has(r.status)) {
        lastError = new UpstreamError(opts.source, r.status, describe(r.body));
        if (i < retries) await sleep(r.retryAfterMs ?? backoffMs * 2 ** i);
        continue;
      }
      if (r.status < 200 || r.status >= 300) throw new UpstreamError(opts.source, r.status, describe(r.body));
      const parsed = schema.safeParse(r.body);
      if (!parsed.success) {
        throw new UpstreamError(opts.source, r.status, `unexpected response shape: ${parsed.error.issues[0]?.message}`);
      }
      cache.set(target, { at: now(), value: parsed.data });
      if (cache.size > maxEntries) cache.delete(cache.keys().next().value as string);
      return parsed.data;
    }
    if (lastError instanceof UpstreamError) throw lastError;
    throw new UpstreamError(opts.source, 0, `request failed: ${String(lastError)}`);
  }

  return { getJson, url };
}


function describe(body: unknown): string {
  if (body && typeof body === 'object') {
    const b = body as Record<string, unknown>;
    const msg = b.error ?? b.message;
    if (typeof msg === 'string') return msg;
  }
  return typeof body === 'string' ? body.slice(0, 200) : 'request failed';
}

export type HttpClient = ReturnType<typeof createHttpClient>;
