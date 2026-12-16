# Metal Oracle as an MCP server

The same four tools the web agent uses, served over stdio to any MCP host (Claude Desktop, Claude
Code, MCP Inspector). The host's own model does the reasoning; this server only looks things up.

| Tool | Source | What it returns |
|---|---|---|
| `search_artists` | MusicBrainz | Bands by tag, country, formation year or name, with tags and a source link |
| `get_artist` | MusicBrainz | One band: area, formation, all tags, links (Bandcamp, website, socials) |
| `search_setlists` | setlist.fm | Past concerts by artist, city, country, venue, tour, year or date, newest first, without songs |
| `get_setlist` | setlist.fm | One concert with its songs in order, marking encores, covers and recorded intros |

Every tool is read-only and idempotent and reads from the web; the annotations say so, so hosts can
run them without asking each time. Bad input and upstream failures come back as tool errors the
model can read (`isError: true`), never as crashes.

The server also sends instructions at connection time: cite the source links, treat few tag results
as thin coverage, and call `get_setlist` for songs.

## Setup

Needs Node 24 and a checkout of this repository with `pnpm install` done.

Keys stay in the repository's `.env` (see `.env.example`). Without `SETLISTFM_API_KEY` the
MusicBrainz tools still work and the concert tools answer with how to get a free key.

### Claude Desktop

```sh
pnpm --filter @metal-oracle/mcp claude-desktop            # prints the entry for this machine
pnpm --filter @metal-oracle/mcp claude-desktop --install  # adds it to the config, keeping other servers (backup in .bak)
```

The entry uses absolute paths, because Claude Desktop does not start servers from a shell:

```json
{
  "mcpServers": {
    "metal-oracle": {
      "command": "/absolute/path/to/node",
      "args": [
        "--env-file-if-exists=/absolute/path/to/metal-oracle/.env",
        "/absolute/path/to/metal-oracle/packages/mcp/src/server.ts"
      ]
    }
  }
}
```

Restart Claude Desktop, then ask, for example: "Which songs did Sepultura play at their last show
in Barcelona?"

### Claude Code

```sh
claude mcp add metal-oracle -- node --env-file-if-exists="$PWD/.env" "$PWD/packages/mcp/src/server.ts"
```

### MCP Inspector

```sh
npx @modelcontextprotocol/inspector node --env-file-if-exists=.env packages/mcp/src/server.ts
```

## Tests

`pnpm --filter @metal-oracle/mcp test` connects a real MCP client to the server in memory (tool
list, annotations, results, errors, the missing-key message) and once over stdio to the real
process. No test reaches MusicBrainz or setlist.fm.
