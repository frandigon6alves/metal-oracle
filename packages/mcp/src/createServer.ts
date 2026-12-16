import { McpServer } from '@modelcontextprotocol/server';
import { runTool, tools, type ToolContext } from '@metal-oracle/core';

export const SERVER_NAME = 'metal-oracle';
export const SERVER_VERSION = '0.1.0';

/** Sent to the host at connection time. The same facts the web agent's prompt is built on. */
export const INSTRUCTIONS = `Metal Oracle looks up heavy metal bands in MusicBrainz and past concerts in setlist.fm.
- Every result carries a source link: cite it when you use the result.
- Genre tags are added by the community and many bands have none. Few results usually mean thin coverage, not few bands.
- search_setlists returns concerts newest first and without songs; call get_setlist for the songs. Songs with tape: true were played from a recording.
- setlist.fm only knows concerts that already happened.`;

const TITLES: Record<string, string> = {
  search_artists: 'Search bands',
  get_artist: 'Band details',
  search_setlists: 'Search concerts',
  get_setlist: 'Concert setlist',
};

/**
 * The MCP server over the core tools. Tool names, descriptions and input schemas come from core,
 * so the web agent and MCP hosts call exactly the same tools.
 */
export function createServer(ctx: ToolContext): McpServer {
  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION }, { instructions: INSTRUCTIONS });
  for (const t of tools) {
    server.registerTool(
      t.name,
      {
        title: TITLES[t.name] ?? t.name,
        description: t.description,
        inputSchema: t.input,
        // Lookups only: nothing is written, the same call returns the same data, the data comes from the web.
        annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true },
      },
      async (input: unknown) => {
        const { ok, result } = await runTool(t.name, input, ctx);
        if (!ok) {
          const message = typeof result === 'object' && result && 'error' in result ? String(result.error) : JSON.stringify(result);
          return errorResult(message);
        }
        return { content: [{ type: 'text' as const, text: JSON.stringify(result) }] };
      },
    );
  }
  return server;
}

function errorResult(text: string) {
  return { content: [{ type: 'text' as const, text }], isError: true };
}
