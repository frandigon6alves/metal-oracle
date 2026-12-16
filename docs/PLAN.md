# Metal Oracle — plan

Ask about metal in plain language and get answers grounded in open music data, with every lookup
the agent made visible. Example: *"Doom bands with female vocals from Brazil, formed after 2015,
that played in Europe this year."*

The same tools run in two places: a streaming chat in the web app, and an MCP server you can plug
into Claude or any other MCP client.

## Why this project (what it demonstrates)

| Skill hiring managers ask for | Where it shows |
|---|---|
| Streaming LLM UI | Chat over SSE: token streaming, cancel, retry, error states |
| Agents and tool calling | The model calls typed tools; the UI shows each call, its input, timing and result |
| MCP | `packages/mcp` exposes the same tools over stdio |
| Evals | Golden questions with expected tool calls and facts, graded by code; CI fails on regressions |
| Production concerns | Rate limits per upstream, caching, retries, cost and latency per answer |
| Frontend quality | Accessibility, Web Vitals budget in CI, Playwright tests with a mocked stream |

## Data sources

| Source | What we use | Limits |
|---|---|---|
| [MusicBrainz](https://musicbrainz.org/doc/MusicBrainz_API) | Artists, tags (genres, "female vocals"), areas, formation dates, releases | 1 request/s per IP; a descriptive `User-Agent` is mandatory |
| [setlist.fm](https://api.setlist.fm/docs/1.0/index.html) | Concerts, venues, cities, songs played, tours | API key (free, non-commercial); about 2 requests/s and 1,440/day |

Known gap: community tags are sparse. "female vocals" matched only 4 doom artists formed after 2010
in a live test, so the agent must say when a filter relies on tags and coverage may be partial.

Not used: the Spotify Web API (recommendations, related artists and audio features are closed
to new apps) and Encyclopaedia Metallum (no API; its terms forbid scraping).

## Design

The page must look modern and polished, not like a developer demo. Direction:

- **Dark first**, near-black background with one hot accent (molten orange) and a light theme as
  an option. Metal in attitude, not in clichés: no gothic body text, no skulls.
- **Type:** a condensed display face for headings and band names, a clean sans for reading text,
  a mono face for tool calls. Self-hosted, subset, `font-display: swap`.
- **Answers as rich cards, not walls of text:** band cards (tags as chips, country, formation
  year, links), concert cards and a map of the shows, setlists as a numbered list with encores
  and covers marked.
- **The agent at work is part of the show:** each tool call appears as a card that goes from
  running (with elapsed time) to done, collapsible, with its input and a link to the source.
- **Motion with purpose:** text streams in, cards enter softly; everything respects
  `prefers-reduced-motion`.
- **Components:** Tailwind CSS with accessible primitives (Radix / shadcn/ui), designed tokens
  for colour, spacing and radius in one place.
- **Quality bar:** Lighthouse 95+ in performance and accessibility, no layout shift while
  streaming, keyboard and screen-reader friendly, responsive from 360 px.

A clickable mockup is approved before milestone 3 starts.

## Architecture

```
packages/core   typed clients (rate limit, cache, retries, schema validation) + tool definitions
packages/agent  provider-agnostic agent loop (free local model via Ollama; Claude optional), terminal script
apps/web        Next.js (App Router): chat UI, agent loop, SSE endpoint, EN/ES pages
packages/mcp    MCP server (stdio) over the same tools
evals/          golden questions, recorded API responses, scorer, report
```

The tools live in `core` only once. The web agent and the MCP server import them; nothing about
MusicBrainz or setlist.fm is written twice.

## Milestones

| # | Scope | Done when |
|---|---|---|
| 1 | `core`: MusicBrainz and setlist.fm clients, rate limiter, cache, schemas, tool definitions | Unit tests pass offline with recorded fixtures |
| 2 | Agent loop over a provider interface: a free local model (Ollama) by default, a Claude adapter that is optional and never required; cost and latency per answer | A question returns a grounded answer in a terminal script |
| 3 | Web app: SSE endpoint, chat, tool-call timeline, cancel/retry, EN/ES pages, following the approved mockup | Playwright tests pass against a mocked stream; Lighthouse 95+ |
| 4 | MCP server | Works in Claude Desktop with a documented config |
| 5 | Evals: golden questions with tool-call and fact checks graded by code (no model as judge), run on the local model against recorded API responses | Report and score committed; CI checks the committed score and runs the tests, with no model in CI |
| 6 | Polish: README with demo GIF and architecture, Web Vitals budget in CI | README shows the project without running it; CI fails on a performance regression |
| 7 | Public demo that replays recorded answers on free hosting (on hold) | Public repo, live demo with no model on the server |

## Milestone 3 notes

- Lighthouse on `/es` (production build, local): 100 / 100 / 100 / 100 on mobile and desktop.
- No component library: the page needs a handful of buttons and lists, so Tailwind alone keeps the
  bundle small. Radix comes in if a real dialog or menu appears.
- The conversation lives in the browser (sessionStorage) and is sent back with each question; the
  server validates its shape and size. Nothing is stored on the server.

## Milestone 4 notes

- MCP TypeScript SDK v2 (`@modelcontextprotocol/server` 2.5, spec 2026-07-28), stdio through `serveStdio`.
- Verified with the SDK's own client: in memory in the tests, and live over stdio against
  MusicBrainz and setlist.fm. Claude Desktop is installed on the dev machine but has never been
  opened, so the Desktop check is still to do; the config script and docs are ready.
- A missing setlist.fm key no longer stops the server, web app or terminal script at startup: the
  concert tools answer with how to get a key.

## Milestone 5 notes

- `pnpm eval` runs the golden questions on qwen3:8b through Ollama and writes
  [evals/REPORT.md](../evals/REPORT.md). Checks are code over the tool calls and the answer
  (tool and arguments, text, links, language): no model grades another, so a run costs nothing.
- MusicBrainz and setlist.fm answers are recorded as raw HTTP, keyed by URL (headers, and with them
  the API key, are never stored). A fix in how `core` reads a response needs no new recording, and
  `pnpm eval --mode replay` runs with no network.
- CI has no model: `pnpm test` checks the committed report (score floor 80%, every question run
  with the checks defined today) besides the unit and end-to-end tests.
- The first full run (82%) showed the 8B model answering famous-band questions from memory, with
  invented facts and invented MusicBrainz links. A prompt rule did not stop it, so the agent now
  checks every answer in code: an answer with no tool result behind it, or a source link that no
  tool returned, is discarded once and the model is told why. The web page clears the discarded
  text; the terminal script prints a note.

## Milestone 6 notes

- The GIF and screenshots are real answers from qwen3:8b on a laptop, captured with Playwright and
  encoded without ffmpeg; the GIF is sped up and says so.
- Fixed while capturing: the answer column narrowed when the map arrived at the end of an answer,
  and answers without concerts ran the full page width. Once a question is asked the side column
  is kept, so the text never reflows.
- Lighthouse CI on the production build of `/en` and `/es` (three runs each, median): local runs
  score 100 in every category with LCP about 0.76 s, TBT under 10 ms and CLS 0. Only the start page
  is measured: an answer needs a model.

## Eval seeds

Failures seen with a small local model (qwen3:8b), first while building the agent and then in the
first eval run. Each is a golden question, so a regression fails the evals.

| Question | Failure | Fix |
|---|---|---|
| Songs of Sepultura's last show in Barcelona | Invented a song list: the concert search returns no songs | Concert lists say songs are not included and name `get_setlist`; prompt says finish the job |
| Same | Added `year=2026`, which the user never asked for, and found nothing | Prompt limits the date to relative phrases; an empty result names its filters and suggests dropping one |
| Same | Listed the recorded intro as a song played live | Prompt: songs with `tape: true` are listed apart |
| Same | Looked the band up by tags instead of by name | Tool description: pass only `name` for a named band |
| Doom bands with female vocals after 2010 | 4 results, no warning that tag coverage is thin | A search by tag with under 20 matches carries a note saying the list is likely incomplete |
| Where and when was Sepultura formed? | Answered from memory ("Brasília") with an invented MusicBrainz link | Grounding check in the agent loop; the formation city (`formedIn`) is now in the tool result |
| Where did Metallica play in Spain in 2024? | Invented a concert, with a made-up setlist.fm link | Grounding check |
| What is Gojira's official website? | Called `get_artist` with a guessed id; later, gave the MusicBrainz page as the official site | The not-found error says ids come from `search_artists`; search results say links come from `get_artist` |
| Same | Found the band and its id, then asked "Would you like me to look up the website?" instead of calling `get_artist` | Open: the prompt already says never to ask permission |

## Rules

- Code, docs, commits and the repo are in English. Pages are in English and Spanish.
- The model never invents facts: every band, date or concert in an answer comes from a tool
  result, and the answer links to the source page.
- Free to run: a local model and free APIs. No step needs a paid API; Claude is an optional
  provider.
- Secrets only from `.env` (`SETLISTFM_API_KEY`; `ANTHROPIC_API_KEY` only to try Claude).
- Tests never call the network: they use recorded fixtures.
