import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { FetchLike, HttpClientOptions } from '../src/http.ts';

export function fixture(name: string): unknown {
  return JSON.parse(readFileSync(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)), 'utf8'));
}

export interface Reply {
  status?: number;
  body?: unknown;
  headers?: Record<string, string>;
}

/** A fetch that answers from a queue (or a function of the URL) and records every call. */
export function fakeFetch(answer: Reply[] | ((url: URL) => Reply)) {
  const calls: { url: URL; headers: Record<string, string> }[] = [];
  const queue = Array.isArray(answer) ? [...answer] : null;
  const fetch: FetchLike = async (input, init) => {
    const url = new URL(input);
    calls.push({ url, headers: (init?.headers ?? {}) as Record<string, string> });
    const r = queue ? queue.shift() : (answer as (u: URL) => Reply)(url);
    if (!r) throw new Error(`no fake reply left for ${url}`);
    return new Response(r.body === undefined ? '' : JSON.stringify(r.body), {
      status: r.status ?? 200,
      headers: { 'content-type': 'application/json', ...r.headers },
    });
  };
  return { fetch, calls };
}

/** Fake clock: `sleep` advances time instantly and records how long each wait was. */
export function fakeClock(start = 1_000_000) {
  let t = start;
  const sleeps: number[] = [];
  const http: Partial<HttpClientOptions> = {
    now: () => t,
    sleep: async (ms) => {
      sleeps.push(ms);
      t += ms;
    },
  };
  return { http, sleeps, advance: (ms: number) => (t += ms) };
}
