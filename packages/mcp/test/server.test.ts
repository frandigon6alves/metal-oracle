import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { setlistFmOrUnconfigured, type ToolContext } from '@metal-oracle/core';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { createServer, INSTRUCTIONS } from '../src/createServer.ts';

const MBID = '00000000-0000-4000-8000-000000000001';

/** Clients that answer from memory: these tests never reach MusicBrainz or setlist.fm. */
function fakeContext() {
  const calls: unknown[] = [];
  const ctx = {
    musicbrainz: {
      async searchArtists(q: unknown) {
        calls.push(q);
        return {
          total: 1,
          artists: [{ mbid: MBID, name: 'Velvet Pyre', type: 'Group', country: 'BR', area: 'Brazil', formedIn: 'Curitiba', formed: '2019', disbanded: null, disambiguation: null, tags: ['stoner doom'], source: `https://musicbrainz.org/artist/${MBID}` }],
        };
      },
      async getArtist() {
        throw new Error('musicbrainz: The MusicBrainz web server is currently busy.');
      },
    },
    setlistfm: {
      async searchSetlists() {
        return { total: 0, page: 1, pages: 0, setlists: [] };
      },
      async getSetlist() {
        return null;
      },
    },
  };
  return { ctx: ctx as unknown as ToolContext, calls };
}

let cleanup: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const c of cleanup) await c();
  cleanup = [];
});

async function connect(setlistfmKey: string | undefined = 'key') {
  const { ctx, calls } = fakeContext();
  if (!setlistfmKey) ctx.setlistfm = setlistFmOrUnconfigured(setlistfmKey);
  const handler = createMcpHandler(() => createServer(ctx));
  const client = new Client({ name: 'test', version: '1.0.0' });
  await client.connect(
    new StreamableHTTPClientTransport(new URL('http://test.local/mcp'), { fetch: (url, init) => handler.fetch(new Request(url, init)) }),
  );
  cleanup.push(async () => {
    await client.close();
    await handler.close();
  });
  return { client, calls };
}

const text = (r: { content?: unknown }) => (r.content as { type: string; text: string }[])[0]!.text;

describe('MCP server', () => {
  it('lists the four core tools as read-only lookups, with schemas and instructions', async () => {
    const { client } = await connect();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual(['search_artists', 'get_artist', 'search_setlists', 'get_setlist']);
    const search = tools[0]!;
    expect(search.title).toBe('Search bands');
    expect(search.annotations).toMatchObject({ readOnlyHint: true, idempotentHint: true, openWorldHint: true });
    expect(Object.keys((search.inputSchema as { properties: object }).properties)).toEqual(
      expect.arrayContaining(['tags', 'country', 'formedFrom', 'formedTo', 'name', 'limit']),
    );
    expect(client.getInstructions()).toBe(INSTRUCTIONS);
  });

  it('runs a tool and returns its result as JSON text', async () => {
    const { client, calls } = await connect();
    const r = await client.callTool({ name: 'search_artists', arguments: { tags: ['doom metal'], country: 'BR' } });
    expect(r.isError).toBeFalsy();
    expect(JSON.parse(text(r))).toMatchObject({ total: 1, artists: [{ name: 'Velvet Pyre', formedIn: 'Curitiba', source: expect.stringContaining(MBID) }] });
    expect(calls).toEqual([{ tags: ['doom metal'], country: 'BR', limit: 15 }]);
  });

  it('reports bad input and upstream failures as tool errors', async () => {
    const { client } = await connect();
    const bad = await client.callTool({ name: 'search_artists', arguments: { country: 'Brazil' } });
    expect(bad.isError).toBe(true);

    const busy = await client.callTool({ name: 'get_artist', arguments: { mbid: MBID } });
    expect(busy).toMatchObject({ isError: true });
    expect(text(busy)).toContain('currently busy');
  });

  it('explains how to enable setlist.fm when no key is set', async () => {
    const { client } = await connect('');
    const r = await client.callTool({ name: 'search_setlists', arguments: { artistName: 'Sepultura' } });
    expect(r.isError).toBe(true);
    expect(text(r)).toContain('SETLISTFM_API_KEY');
  });

  it('starts as a real stdio process, as an MCP host runs it', async () => {
    const client = new Client({ name: 'test', version: '1.0.0' });
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [fileURLToPath(new URL('../src/server.ts', import.meta.url))],
      env: { PATH: process.env.PATH ?? '', SETLISTFM_API_KEY: '' },
      stderr: 'pipe',
    });
    await client.connect(transport);
    cleanup.push(() => client.close());
    const { tools } = await client.listTools();
    expect(tools).toHaveLength(4);
    expect(client.getServerVersion()).toMatchObject({ name: 'metal-oracle', version: '0.1.0' });
  }, 20_000);
});
