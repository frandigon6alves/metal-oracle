# Metal Oracle

Ask about metal in plain language and get answers grounded in open music data, with every lookup
the agent made visible.

> Work in progress. See [docs/PLAN.md](docs/PLAN.md) for the scope and milestones.

## Status

| Milestone | State |
|---|---|
| 1. Core: MusicBrainz and setlist.fm clients, tools | Done |
| 2. Agent loop with Claude tool use | Next |
| 3. Web app (chat, tool-call timeline, EN/ES) | Planned |
| 4. MCP server | Planned |
| 5. Evals in CI | Planned |
| 6. Polish and deploy | Planned |

## Develop

```sh
pnpm install
cp .env.example .env   # fill in the keys
pnpm test              # offline: recorded fixtures, no network
pnpm typecheck
```

Node 24 and pnpm 11.

## Data

Artist data from [MusicBrainz](https://musicbrainz.org) (CC0). Concert data from
[setlist.fm](https://www.setlist.fm). Each answer links back to the source page.
