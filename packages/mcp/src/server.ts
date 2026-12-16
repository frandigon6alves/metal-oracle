#!/usr/bin/env node
/**
 * Metal Oracle as an MCP server over stdio, for Claude Desktop or any MCP host.
 * stdout carries the protocol: log with console.error only.
 */
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { createMusicBrainz, setlistFmOrUnconfigured } from '@metal-oracle/core';
import { createServer } from './createServer.ts';

const setlistfmKey = process.env.SETLISTFM_API_KEY ?? '';

// One set of clients for the whole process, so MusicBrainz's one-request-per-second limit holds.
const ctx = {
  musicbrainz: createMusicBrainz({ contact: process.env.MUSICBRAINZ_CONTACT ?? 'https://github.com/frandigon6alves/metal-oracle' }),
  setlistfm: setlistFmOrUnconfigured(setlistfmKey),
};

const handle = serveStdio(() => createServer(ctx));
console.error(`metal-oracle MCP server ready${setlistfmKey ? '' : ' (setlist.fm disabled: no SETLISTFM_API_KEY)'}`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => void handle.close());
}
