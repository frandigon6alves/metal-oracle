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
| Agents and tool calling | Claude calls typed tools; the UI shows each call, its input, timing and result |
| MCP | `packages/mcp` exposes the same tools over stdio |
| Evals | Golden questions with expected tool calls and facts; CI fails on regressions |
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

## Architecture

```
packages/core   typed clients (rate limit, cache, retries, schema validation) + tool definitions
apps/web        Next.js (App Router): chat UI, agent loop, SSE endpoint, EN/ES pages
packages/mcp    MCP server (stdio) over the same tools
evals/          golden questions, recorded fixtures, scorer
```

The tools live in `core` only once. The web agent and the MCP server import them; nothing about
MusicBrainz or setlist.fm is written twice.

## Milestones

| # | Scope | Done when |
|---|---|---|
| 1 | `core`: MusicBrainz and setlist.fm clients, rate limiter, cache, schemas, tool definitions | Unit tests pass offline with recorded fixtures |
| 2 | Agent loop with Claude tool use, SSE endpoint, cost and latency per answer | A question returns a grounded answer in a terminal script |
| 3 | Web app: chat, tool-call timeline, cancel/retry, EN/ES pages, accessible | Playwright tests pass against a mocked stream |
| 4 | MCP server | Works in Claude Desktop with a documented config |
| 5 | Evals: ~30 golden questions, tool-call and fact checks, CI job | Score in the README; CI fails if it drops |
| 6 | Polish: README with demo GIF and architecture, Web Vitals budget, deploy | Public repo, live demo |

## Rules

- Code, docs, commits and the repo are in English. Pages are in English and Spanish.
- The model never invents facts: every band, date or concert in an answer comes from a tool
  result, and the answer links to the source page.
- Secrets only from `.env` (`ANTHROPIC_API_KEY` of a personal account, `SETLISTFM_API_KEY`).
- Tests never call the network: they use recorded fixtures.
