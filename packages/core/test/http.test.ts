import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createHttpClient, UpstreamError } from '../src/http.ts';
import { fakeClock, fakeFetch, fixture } from './helpers.ts';

const Body = z.object({ ok: z.boolean() });

function client(replies: Parameters<typeof fakeFetch>[0], extra = {}) {
  const f = fakeFetch(replies);
  const clock = fakeClock();
  const http = createHttpClient({
    source: 'test',
    baseUrl: 'https://api.example.com/v1',
    headers: { 'User-Agent': 'tests' },
    minIntervalMs: 1000,
    fetch: f.fetch,
    ...clock.http,
    ...extra,
  });
  return { http, calls: f.calls, sleeps: clock.sleeps };
}

describe('http client', () => {
  it('builds the URL under the base path and drops empty params', async () => {
    const { http, calls } = client([{ body: { ok: true } }]);
    await http.getJson('items', { q: 'doom', empty: '', missing: undefined, n: 2 }, Body);
    expect(calls[0]!.url.toString()).toBe('https://api.example.com/v1/items?q=doom&n=2');
  });

  it('spaces requests by the minimum interval, one at a time', async () => {
    const { http, sleeps } = client([{ body: { ok: true } }, { body: { ok: true } }, { body: { ok: true } }]);
    await Promise.all([http.getJson('a', {}, Body), http.getJson('b', {}, Body), http.getJson('c', {}, Body)]);
    expect(sleeps).toEqual([1000, 1000]);
  });

  it('retries a busy upstream (real MusicBrainz 503 body) and then succeeds', async () => {
    const { http, calls } = client([{ status: 503, body: fixture('mb-busy.json') }, { body: { ok: true } }]);
    await expect(http.getJson('a', {}, Body)).resolves.toEqual({ ok: true });
    expect(calls).toHaveLength(2);
  });

  it('honours Retry-After on 429', async () => {
    const { http, sleeps } = client([{ status: 429, headers: { 'retry-after': '7' } }, { body: { ok: true } }]);
    await http.getJson('a', {}, Body);
    expect(sleeps).toContain(7000);
  });

  it('gives up after the retries with the upstream message', async () => {
    const busy = { status: 503, body: fixture('mb-busy.json') };
    const { http, calls } = client([busy, busy, busy], { retries: 2 });
    const err = await http.getJson('a', {}, Body).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(UpstreamError);
    expect((err as UpstreamError).message).toBe('test: The MusicBrainz web server is currently busy. Please try again later.');
    expect(calls).toHaveLength(3);
  });

  it('does not retry a client error', async () => {
    const { http, calls } = client([{ status: 400, body: { error: 'bad query' } }]);
    await expect(http.getJson('a', {}, Body)).rejects.toThrow('test: bad query');
    expect(calls).toHaveLength(1);
  });

  it('maps 404 to null only when asked', async () => {
    const { http } = client([{ status: 404, body: { message: 'not found' } }, { status: 404, body: { message: 'not found' } }]);
    await expect(http.getJson('a', {}, Body, { notFoundAsNull: true })).resolves.toBeNull();
    await expect(http.getJson('a', {}, Body)).rejects.toThrow('not found');
  });

  it('rejects a response with an unexpected shape', async () => {
    const { http } = client([{ body: { ok: 'yes' } }]);
    await expect(http.getJson('a', {}, Body)).rejects.toThrow('unexpected response shape');
  });

  it('serves a repeated request from cache', async () => {
    const { http, calls } = client([{ body: { ok: true } }]);
    await http.getJson('a', { q: 1 }, Body);
    await http.getJson('a', { q: 1 }, Body);
    expect(calls).toHaveLength(1);
  });
});
