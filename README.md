# Metal Oracle

Ask about metal in plain language and get answers grounded in open music data, with every lookup
the agent made visible.

> Work in progress. See [docs/PLAN.md](docs/PLAN.md) for the scope and milestones.

## Status

| Milestone | State |
|---|---|
| 1. Core: MusicBrainz and setlist.fm clients, tools | Done |
| 2. Agent loop (local model via Ollama, Claude) | Done |
| 3. Web app (chat, tool-call timeline, EN/ES) | Done |
| 4. MCP server | Done |
| 5. Evals in CI | Next |
| 6. Polish and deploy | Planned |

## Develop

```sh
pnpm install
cp .env.example .env   # fill in the keys
pnpm test              # offline: recorded fixtures, no network
pnpm typecheck
```

Ask from the terminal. By default it runs a free local model through [Ollama](https://ollama.com):

```sh
ollama pull qwen3:8b
pnpm --filter @metal-oracle/agent ask "Doom metal bands from Brazil formed after 2015"
pnpm --filter @metal-oracle/agent ask --provider anthropic "..."   # Claude: ANTHROPIC_API_KEY or `ant auth login`
```

Tool calls, steps, time, tokens and cost go to stderr; the answer goes to stdout.

Or open the web app at http://localhost:3000 (English at `/en`, Spanish at `/es`):

```sh
pnpm dev
pnpm e2e   # Playwright, desktop and phone, against a mocked answer stream
```

Or use the tools from Claude Desktop or Claude Code through the MCP server: see
[docs/MCP.md](docs/MCP.md).

Band cards, concerts, the map and the setlist are built from the tool results, never from the
model's text, so they can only show what MusicBrainz and setlist.fm returned.

Node 24 and pnpm 11.

## Data

Artist data from [MusicBrainz](https://musicbrainz.org) (CC0). Concert data from
[setlist.fm](https://www.setlist.fm). Each answer links back to the source page.
