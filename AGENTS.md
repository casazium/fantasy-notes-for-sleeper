# Fantasy Notes for Sleeper: notes for contributors and coding agents

Obsidian community plugin that syncs Sleeper fantasy football leagues into markdown notes (leagues, teams, players, matchups, transactions) and a ready-made `Sleeper.base` over them. Read-only, no accounts or keys. [PROPOSAL.md](PROPOSAL.md) is the specification: its MVP scope, rules and milestones decide what gets built. Anything outside the MVP goes in [TODO.md](TODO.md), not in the code.

## Commands

```bash
npm ci
npm run build          # tsc (src) and esbuild → main.js
npm test               # Node's test runner on tests/unit (offline, recorded fixtures)
npm run test:coverage  # the same with a coverage report for src/; fails below the thresholds in tests/run.mjs
npm run test:zones     # the unit tests once per time zone (transaction dates must not depend on it)
npm run test:live      # also tests/live.test.ts against the real Sleeper API
npm run lint           # eslint with eslint-plugin-obsidianmd; must report no warnings
```

The tests need Node 22 or newer. `tests/loader.mjs` compiles each `.ts` file with esbuild and points `obsidian` at `tests/obsidian-shim.ts`.

Live tests read the account to test against from `SLEEPER_TEST_USERNAME` and `SLEEPER_TEST_LEAGUE_ID`, and skip with a message when either is unset. Locally they are set in `.claude/settings.local.json`, which is git-ignored: the repository is public.

## Rules that must hold

- **Only the Sleeper API, only through `requestUrl`.** All HTTP goes through Obsidian's `requestUrl` (with `throw: false`) in `src/sleeper/client.ts`, to `https://api.sleeper.app/v1` and nowhere else. No analytics or telemetry. Typing in settings never makes a request.
- **Responses are untrusted.** Every field in `src/sleeper/types.ts` is optional. Fields marked \* in PROPOSAL.md are undocumented: a missing value means empty, or the stated fallback. If a live response lacks a field that is not marked \*, or disagrees with PROPOSAL.md, stop and report it rather than working around it.
- **The plugin owns only its listed properties and its marked region.** For each note type, the properties in PROPOSAL.md's "Note formats and frontmatter" and the text between `<!-- sleeper:generated -->` and `<!-- sleeper:end -->`. Every other property value, tags, **My notes** and all text outside the markers belong to the user and are kept.
- **Match notes by (`sleeper_type`, `sleeper_id`), never by file name or path.** Never rename or move a note after creating it. With duplicates, the oldest file wins and the others are reported, never written.
- **Write only on change.** Body first with `Vault.process`, then owned properties with `FileManager.processFrontMatter`, each only if it differs. A sync with no new data writes no files.
- **A note is created or changed only when all its data arrived** ("Data each note needs" in PROPOSAL.md). One failed request never aborts a sync; errors go into the one notice.
- **Unit tests never hit the live API.** They use recorded responses in `tests/fixtures/` and a fake vault. Live checks go only in `tests/live.test.ts`.
- **Mobile:** no Node APIs in `src/`, no regex lookbehind (unsupported on iOS before 16.4). Keep `isDesktopOnly: false`.
- **Startup:** `onload` registers commands, the ribbon icon and the settings tab and does nothing else.
- **No runtime dependencies** unless a pull request justifies one.
- **`minAppVersion` is 1.10.3**, the first public Obsidian whose Bases supports group-by. No version checks in code. The settings tab gives declarative definitions for 1.13+ and draws them in `display()` for older versions, like Forecast Journal.
- **Pure modules stay importable by Node:** `import type` for type-only imports, and no TypeScript parameter properties in files tests import.

## Layout

Files marked *planned* arrive in the milestone named; the layout follows PROPOSAL.md's "Architecture".

| File | Role |
| --- | --- |
| `src/main.ts` | Plugin entry: settings tab; later the commands, ribbon icon, status bar and sync lock (milestone 3) |
| `src/settings.ts` | Settings tab (empty until milestone 3: username with Check, notes folder, last sync time) |
| `src/sleeper/` *planned, milestone 2* | `client.ts` (fetch wrappers, concurrency cap of 4, retry on 429 and 5xx), `types.ts`, `playerCache.ts`, `nflTeams.ts`, `derive.ts` and `seasons.ts` (pure) |
| `src/sync/` *planned, milestones 3 to 7* | `syncEngine.ts`, `rollover.ts` (pure), `render/` (one pure renderer per note type), `base.ts` |
| `src/vault/` *planned, milestone 4* | `index.ts`, `noteWriter.ts`, `sections.ts`, `paths.ts`, `links.ts` |
| `tests/unit/` | Unit tests (`*.test.ts`) |
| `tests/live.test.ts` | Opt-in checks against the real Sleeper API |
| `tests/fixtures/` *planned, milestone 2* | Recorded API responses |
| `test-vault/` | Vault for the manual checks in VERIFY.md |

## Findings about the Sleeper API

Live checks record what they find here (milestones 3 and 6): the leagues list before a league's draft, the last week, `state.week` in the postseason, the round that holds offseason transactions, and the `waiver` and `commissioner` transaction types.

## Releasing

Releases are batched: merge changes to `main` through pull requests, but release only when a batch is ready and the full test pass in [RELEASE.md](RELEASE.md) has run. Don't bump the version except to release.
