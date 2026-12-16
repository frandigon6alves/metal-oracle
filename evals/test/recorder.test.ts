import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { NOT_RECORDED, loadRecording, recordingFetch, saveRecording, type Recording } from '../src/recorder.ts';

const URL_A = 'https://musicbrainz.org/ws/2/artist?query=artist%3A%22Sepultura%22&fmt=json';

function fakeNetwork(status = 200) {
  return vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({ count: 1 }), { status }));
}

it('records answers by URL and replays them without the network', async () => {
  const net = fakeNetwork();
  const store: Recording = {};
  const res = await recordingFetch(store, 'auto', net)(URL_A, { headers: { 'x-api-key': 'secret' } });
  expect(await res.json()).toEqual({ count: 1 });
  expect(store).toEqual({ [URL_A]: { status: 200, body: { count: 1 } } });
  expect(JSON.stringify(store)).not.toContain('secret');

  const offline = recordingFetch(store, 'replay', net);
  expect(await (await offline(URL_A)).json()).toEqual({ count: 1 });
  await expect(offline('https://musicbrainz.org/ws/2/other')).rejects.toThrow(NOT_RECORDED);
  expect(net).toHaveBeenCalledTimes(1);
});

it('keeps a 404 (it is data) but not throttling, which would make a replay wait', async () => {
  const store: Recording = {};
  await recordingFetch(store, 'auto', fakeNetwork(404))(URL_A);
  expect(store[URL_A]?.status).toBe(404);
  const busy: Recording = {};
  await recordingFetch(busy, 'auto', fakeNetwork(503))(URL_A);
  expect(busy).toEqual({});
});

it('record mode goes to the network even when an answer is stored', async () => {
  const net = fakeNetwork();
  const store: Recording = {};
  await recordingFetch(store, 'auto', net)(URL_A);
  await recordingFetch(store, 'record', net)(URL_A);
  expect(net).toHaveBeenCalledTimes(2);
});

it('saves with sorted keys and loads a missing file as empty', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mo-rec-'));
  const file = join(dir, 'r.json');
  expect(await loadRecording(file)).toEqual({});
  await saveRecording(file, { b: { status: 200, body: 1 }, a: { status: 404, body: 'x' } });
  expect(Object.keys(JSON.parse(await readFile(file, 'utf8')))).toEqual(['a', 'b']);
});
