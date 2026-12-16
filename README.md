# Metal Oracle

Ask about heavy metal in plain language. An AI agent looks the answer up in open music data
(MusicBrainz and setlist.fm), shows every lookup it makes, and never states a fact it did not find.

![Asking which songs Sepultura played at their last show in Barcelona: the agent searches setlist.fm, opens the setlist, and the answer, map and setlist appear](docs/media/demo.gif)

<sub>A real answer from a free model running on a laptop (qwen3:8b through Ollama), sped up: it took 51 s.</sub>

- **A streaming chat** in English and Spanish. Each tool call appears as it runs, with its input,
  time and result; band cards, a concert map and the setlist are built from those results.
- **An MCP server** with the same tools, for Claude Desktop, Claude Code or any MCP client.
- **Evals** that grade the agent in code and caught the local model inventing facts, which led to a
  grounding check in the agent loop.
- **Free to run.** The model runs on your machine and both data sources are free. A Claude
  adapter exists, but nothing depends on it.

| Bands, from one MusicBrainz search | On a phone |
|---|---|
| ![Band cards with formation city, year, genre tags and a MusicBrainz link, and a note that tags are sparse](docs/media/bands.png) | ![The same Sepultura answer on a phone: question, agent trace and the start of the answer](docs/media/mobile.png) |

## How it works

```mermaid
flowchart LR
  web["Web app<br/>Next.js, React"] -- "question + history" --> api["/api/ask<br/>server-sent events"]
  api -- "steps, tool calls, text" --> web
  api --> agent["Agent loop<br/>packages/agent"]
  agent <--> model[("Local model<br/>Ollama · qwen3:8b")]
  agent --> tools["Tools<br/>packages/core"]
  client["Claude Desktop,<br/>any MCP client"] --> mcp["MCP server<br/>packages/mcp"] --> tools
  tools --> mb[("MusicBrainz")]
  tools --> sfm[("setlist.fm")]
```

The four tools (`search_artists`, `get_artist`, `search_setlists`, `get_setlist`) are written once in
`packages/core`: typed clients with per-host rate limits, retries, a small cache and schema
validation of every response. The agent loop talks to models through one small interface, so the
local model and Claude are interchangeable.

### Keeping answers true

1. **Facts come from tools only.** The prompt says so, and tool results carry notes where a small
   model goes wrong: concert lists say songs need `get_setlist`, a tag search with few matches says
   the list is likely incomplete, and an empty search names the filters to drop.
2. **The agent loop checks each answer in code.** An answer with no tool result behind it, or one
   citing a MusicBrainz or setlist.fm link that no tool returned, is discarded once and the model
   is told why. The page clears the discarded text.
3. **The page shows only data.** Band cards, concerts, the map and the setlist are built from the
   tool results, never from the model's text.

## What the evals found

`pnpm eval` runs nine golden questions on the local model against recorded API answers, and grades
each one in code: which tools it called with which arguments, what the answer says, which sources
it links, which language it is in. No model grades another, so a run costs nothing and gives the
same score twice.

The first run scored 82%. Asked where Sepultura formed, the model answered "Brasília" from memory,
with a MusicBrainz link it made up; asked where Metallica played in Spain in 2024, it invented a
concert. A stricter prompt did not stop it, so the agent loop gained the grounding check above, and
the tool results gained the notes. The current score:

**<!-- eval-score -->37/39 checks (95%), 8/9 questions fully right<!-- /eval-score -->** · full
answers in [evals/REPORT.md](evals/REPORT.md), every failure and its fix in
[docs/PLAN.md](docs/PLAN.md#eval-seeds).

## Quality

- Unit tests run offline on recorded responses; Playwright drives the page on a desktop and a phone
  against a mocked answer stream.
- Lighthouse 100 in performance, accessibility, best practices and SEO on the start page in both
  languages; CI fails below a budget (performance 90, LCP 2 s, TBT 200 ms, CLS 0.05).
- CI checks the committed eval report too: it fails if the score drops below 80% or a question
  changed without being run again. CI needs no model and no keys.
- No layout shift while an answer streams, keyboard and screen-reader friendly, 360 px and up.

## Run it

Node 24 and pnpm 11. Get a free setlist.fm key at https://www.setlist.fm/settings/api.

```sh
pnpm install
cp .env.example .env              # add SETLISTFM_API_KEY
ollama pull qwen3:8b              # https://ollama.com

pnpm dev                          # web app at http://localhost:3000 (/en, /es)
pnpm --filter @metal-oracle/agent ask "Doom metal bands from Brazil formed after 2015"
```

The terminal script prints each tool call, the time and the token count to stderr, and the answer
to stdout. To try Claude instead: `--provider anthropic` with `ANTHROPIC_API_KEY` set.

For the MCP server in Claude Desktop or Claude Code, see [docs/MCP.md](docs/MCP.md).

```sh
pnpm test                         # every package, offline
pnpm typecheck
pnpm e2e                          # Playwright
pnpm --filter @metal-oracle/web lighthouse
pnpm eval                         # golden questions on the local model (a few minutes)
pnpm eval --case brazil-doom      # one question
pnpm eval --mode replay           # recorded answers only, no network
```

## Layout

```
packages/core    MusicBrainz and setlist.fm clients, the four tools
packages/agent   agent loop, Ollama and Claude adapters, terminal script
packages/mcp     MCP server over stdio
apps/web         Next.js chat: SSE route, agent trace, cards, map, setlist
evals            golden questions, code graders, recorded API answers, report
```

## Status

| Milestone | State |
|---|---|
| 1. Core: MusicBrainz and setlist.fm clients, tools | Done |
| 2. Agent loop (free local model via Ollama) | Done |
| 3. Web app (chat, tool-call timeline, EN/ES) | Done |
| 4. MCP server | Done |
| 5. Evals (local model, graded by code, checked in CI) | Done |
| 6. Polish: README, performance budget in CI | Done |
| 7. Public demo with recorded answers | Later |

Scope, design decisions and notes per milestone: [docs/PLAN.md](docs/PLAN.md).

## Data

Artist data from [MusicBrainz](https://musicbrainz.org) (CC0). Concert data from
[setlist.fm](https://www.setlist.fm). Each answer links back to the source page.
