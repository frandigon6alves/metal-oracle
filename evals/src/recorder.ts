import { readFile, writeFile } from 'node:fs/promises';
import type { FetchLike } from '@metal-oracle/core';

/**
 * Records the raw HTTP answers of MusicBrainz and setlist.fm, so a question can run again on the
 * same data: the score then measures the model, not a band that played a new show last week.
 * Recording below the clients means a fix in how `core` reads a response needs no new recording.
 *
 * - `replay`: only recorded answers; a request never made before fails the call.
 * - `record`: every request goes to the network and the answer is saved.
 * - `auto`:   recorded when there is one, otherwise the network (and the answer is saved).
 *
 * The key is the URL alone: request headers, where the setlist.fm API key travels, are never stored.
 */
export type Mode = 'replay' | 'record' | 'auto';

/** URL → status and body (parsed when it is JSON, so the file reads and diffs well). */
export type Recording = Record<string, { status: number; body: unknown }>;

export const NOT_RECORDED = 'not recorded';

export function recordingFetch(store: Recording, mode: Mode, live: FetchLike = globalThis.fetch): FetchLike {
  return async (input, init) => {
    const key = String(input);
    const hit = store[key];
    if (hit && mode !== 'record') return new Response(typeof hit.body === 'string' ? hit.body : JSON.stringify(hit.body), { status: hit.status, headers: { 'content-type': 'application/json' } });
    if (mode === 'replay') throw new Error(`${NOT_RECORDED}: ${key}`);
    const res = await live(input, init);
    const body = await res.text();
    // Throttling is the upstream's state, not data: keep it out, so a replay never waits on it.
    if (res.status !== 429 && res.status < 500) store[key] = { status: res.status, body: parse(body) };
    return new Response(body, { status: res.status, headers: res.headers });
  };
}

export async function loadRecording(path: string): Promise<Recording> {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as Recording;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return {};
    throw e;
  }
}

/** Keys sorted, so a re-run that changes nothing leaves the file as it was. */
export async function saveRecording(path: string, store: Recording): Promise<void> {
  const sorted = Object.fromEntries(Object.keys(store).sort().map((k) => [k, store[k]]));
  await writeFile(path, `${JSON.stringify(sorted, null, 1)}\n`);
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
