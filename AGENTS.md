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
- **`minAppVersion` is 1.10.3**, the first public Obsidian whose Bases supports group-by. No version checks in code, with one exception: the settings tab gives declarative definitions for 1.13+ and draws them in `display()` for older versions, like Forecast Journal, and its `refresh()` redraws with `update()` behind `requireApiVersion("1.13.0")`, because that method is new in 1.13 and lint requires the guard.
- **Pure modules stay importable by Node:** `import type` for type-only imports, and no TypeScript parameter properties in files tests import.

## Layout

Files marked *planned* arrive in the milestone named; the layout follows PROPOSAL.md's "Architecture".

| File | Role |
| --- | --- |
| `src/main.ts` | Plugin entry: settings tab, "Sync now" command and ribbon icon, status bar, first-run behaviour |
| `src/settings.ts` | Settings tab: username with Check, tracked leagues, notes folder, last sync time |
| `src/settingsData.ts` | Saved settings (`data.json`) and reading them back safely (pure) |
| `src/leaguePicker.ts` | League picker modal: leagues by season and "Add league by ID or link" |
| `src/sleeper/client.ts` | Typed wrappers for each endpoint: `requestUrl` only, at most 4 requests in flight, retry with doubling waits on 429, 5xx and network errors |
| `src/sleeper/types.ts` | API response types, every field optional |
| `src/sleeper/account.ts` | Check a username, list the picker's seasons, look up a league by ID or link |
| `src/sleeper/nflTeams.ts`, `derive.ts`, `seasons.ts` | Team names, the rules in "Deriving values from the API", and league status and weeks to sync (pure) |
| `src/sleeper/drafts.ts` | 0.2: which drafts get a note and their names, pick labels, picking team and player, auction price, and future pick ownership (pure) |
| `src/sleeper/playerCache.ts` | The player database trimmed to five fields, in `players.json` in the plugin's folder, fetched at most once a day |
| `src/sync/syncEngine.ts` | One sync run (fetch, index, decide, resolve every file, render and write), its notice and the lock |
| `src/sync/render/` | `common.ts` (league model, links), `league.ts`, `team.ts`, `player.ts`, `matchup.ts`, `transactions.ts`, `draft.ts` (0.2): pure renderers |
| `src/sync/weeks.ts` | Which matchup weeks and transaction rounds a sync fetches (pure) |
| `src/sync/base.ts` | `Sleeper.base` content, `ensureBase` and `recreateBase` |
| `src/sync/rollover.ts` | Season rollover: which tracked leagues to look for, their renewals by `previous_league_id`, and the tracked list after (pure) |
| `src/vault/index.ts` | (`sleeper_type`, `sleeper_id`) to file from every note's frontmatter, duplicates (oldest wins), taken paths, `waitForMetadata` |
| `src/vault/noteWriter.ts` | `resolveNote` (find or create with the skeleton) and `writeNote` (body, then owned properties, each only if changed) |
| `src/vault/sections.ts`, `paths.ts`, `links.ts` | The generated region and skeleton; file and folder names; property and body links (pure apart from the two Obsidian link calls) |
| `tests/unit/` | Unit tests (`*.test.ts`) |
| `tests/live.test.ts` | Opt-in checks against the real Sleeper API |
| `tests/demo-vault.ts` | Writes a made-up league's notes, synced by the real engine, for the README and listing screenshots (`docs/`, `listing/`) |
| `tests/fixtures/` | `recorded/` real responses (anonymised) and `built/` hand-made ones for game data; see its README |
| `tests/helpers.ts` | Fixture loader and a fake Sleeper server for the shim's `requestUrl` |
| `tests/fake-vault.ts` | A fake vault, metadata cache and file manager over note text, with a small YAML subset, counting every write |
| `test-vault/` | Vault for the manual checks in VERIFY.md |

## Findings about the Sleeper API

Live checks record what they find here (milestones 3 and 6): the leagues list before a league's draft, the last week, `state.week` in the postseason, the round that holds offseason transactions, and the `waiver` and `commissioner` transaction types.

Found on 2026-12-07 (milestone 2, PROPOSAL.md v4.2):

- `rosters[].settings.fpts_against` and `fpts_against_decimal` are documented but missing before a league has scored games. They are optional; missing means 0.
- `users[].metadata.team_name` is missing when the manager set no team name. The team is then named after the display name.
- `state/nfl` also has `league_create_season`, which moves to the next season in December, before `league_season` does. The plugin uses only `league_season`.
- `/players/nfl` is about 15 MB (12,229 players).
- A drafted league that hasn't started already has its week 1 schedule, every matchup at 0 points.
- An unknown username returns 200 with a `null` body; an unknown league ID returns 404 with `null`. The client returns null for both.

Found on 2026-12-08 (milestone 3):

- **The leagues list leaves out a league until its draft is done.** In December 2026 a new 2027 dynasty league was returned by `GET /league/{league_id}` while `pre_draft`, but not by its creator's `GET /user/{user_id}/leagues/nfl/2027` or `/2026`. After its draft it is listed under 2027 (the live test logs where it appears). The picker therefore also has "Add league by ID or link", and shows tracked leagues the list leaves out.

Found on 2026-12-08 (milestone 6), with the test league (10 teams, `playoff_week_start` 15, `playoff_teams` 6, so the last week is 17):

- **The last week.** Matchups exist for weeks 1 to 18, every one at 0 points before the season; week 18 is past the league's last week and still has a full schedule, and weeks 0 and 19 are empty lists. So Sleeper's schedule doesn't show where a league's season ends, and the plugin keeps the formula in PROPOSAL.md (17 here).
- **`state.week`** was 14 on Tuesday 8 December while `display_week` was 13: `week` moves to the next week early in the week, before that week's games. The current week's matchup note therefore exists before its games are played, as PROPOSAL.md's test list expects. The plugin uses only `week`.
- **Transaction rounds** 0, 1 and 2 return 200 with an empty list for a league without transactions.
- **Not yet observable:** what `state.week` and `season_type` do in the NFL postseason (January), which round holds offseason transactions, and the `waiver` and `commissioner` types (the test league has no transactions until its 2027 season, and the test account has no 2026 league). `npm run test:live` logs all of these for the test league and every league the test user has in `league_season`; run it in January and after a real league's first waiver run, and record the results here. Until then the plugin fetches round 1 for a league that hasn't started, and unit tests use the hand-made `built/transactions-3.json`.

Found on 2026-12-08 (milestone D1, PROPOSAL.md v4.5), with the test league:

- `GET /league/{league_id}/drafts` lists its one draft: snake, `complete`, 23 rounds, 10 teams, with every documented field. The list entry has `draft_order` but not `slot_to_roster_id` (only `GET /draft/{draft_id}` has that); the plugin uses neither.
- `GET /draft/{draft_id}/picks` returns all 230 picks with every documented field. **`roster_id` is a number**, though Sleeper's docs show a string; the plugin accepts both. `picked_by` is `""` for teams without an owner. No pick has `metadata.amount` (not an auction).
- `GET /league/{league_id}/traded_picks` is an empty list for a league with no trades.
- League `settings.type` is 2 and `settings.draft_rounds` is 3 for this dynasty league; both undocumented. Future picks therefore cover 2028 to 2030 (the 2027 draft is done).
- **Not yet observable:** whether a renewed dynasty league lists its rookie draft before that draft starts (the test account has no renewed league), and a real auction draft or traded future pick. Unit tests use the hand-made `built/drafts.json`, `built/picks.json` and `built/traded-picks.json`; `npm run test:live` logs the drafts of every league the test user has in `league_season`.

Rollover (milestone 7): a renewed league is found through the user's leagues list for `league_season`, which leaves a league out until its draft is done (see 2026-12-08 above). So a renewed dynasty league is followed only once its new season's draft (often a rookie draft) has run; until then the old season stays tracked, as PROPOSAL.md's "Lifecycle" says. Not yet seen live: the test account has no league that has been renewed.

Found on 2026-12-08 (player list filters, after 0.2.0):

- `GET /players/nfl` takes `?active=true` and `?position=` (both in Sleeper's docs). With `active=true` it returned 9,421 of 12,229 players: 11.5 MB instead of 14.7 MB, and 2.1 MB instead of 2.6 MB gzipped on the wire, about 20% less. Every active player is in the full list, and all 230 rostered and drafted players of the test league were active.
- The plugin keeps the full list: a rostered player who retires or is marked inactive in season would drop out of the cache and lose their player note's details, for about 0.5 MB a day. `position` doesn't help, since leagues roster every position. See TODO.md.

## Releasing

Releases are batched: merge changes to `main` through pull requests, but release only when a batch is ready and the full test pass in [RELEASE.md](RELEASE.md) has run. Don't bump the version except to release.
