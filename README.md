# Metal Oracle

Ask about metal in plain language and get answers grounded in open music data, with every lookup
the agent made visible.

> Work in progress. See [docs/PLAN.md](docs/PLAN.md) for the scope and milestones.

## Status

| Milestone | State |
|---|---|
| 1. Core: MusicBrainz and setlist.fm clients, tools | Done |
| 2. Agent loop (free local model via Ollama) | Done |
| 3. Web app (chat, tool-call timeline, EN/ES) | Done |
| 4. MCP server | Done |
| 5. Evals (local model, graded by code, checked in CI) | Done |
| 6. Polish and deploy | Next |

Evals on the local model (qwen3:8b): <!-- eval-score -->37/39 checks (95%), 8/9 questions fully right<!-- /eval-score -->. See
[evals/REPORT.md](evals/REPORT.md).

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
```

Everything runs at no cost: the model runs on your machine and both music APIs are free. A Claude
adapter exists as an option (`--provider anthropic`, needs `ANTHROPIC_API_KEY`) but nothing
depends on it.

Tool calls, steps, time, tokens and cost go to stderr; the answer goes to stdout.

Or open the web app at http://localhost:3000 (English at `/en`, Spanish at `/es`):

```sh
pnpm dev
pnpm e2e   # Playwright, desktop and phone, against a mocked answer stream
```

Run the evals (a few minutes on the local model; recorded API answers, no cost):

```sh
pnpm eval                      # every question
pnpm eval --case brazil-doom   # one question
pnpm eval --mode replay        # no network at all
```

Or use the tools from Claude Desktop or Claude Code through the MCP server: see
[docs/MCP.md](docs/MCP.md).

Band cards, concerts, the map and the setlist are built from the tool results, never from the
model's text, so they can only show what MusicBrainz and setlist.fm returned.

Node 24 and pnpm 11.

## Data

Artist data from [MusicBrainz](https://musicbrainz.org) (CC0). Concert data from
[setlist.fm](https://www.setlist.fm). Each answer links back to the source page.
