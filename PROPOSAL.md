# Fantasy Notes for Sleeper: Plugin Proposal (v4.5)

Dec 7, 2026 · @Bob · Casazium

## Summary

Fantasy Notes for Sleeper is an Obsidian plugin that pulls a Sleeper fantasy football league into plain markdown notes (leagues, teams, players, matchups, transactions) and ships a ready-made Bases file over them, so users can browse and query their league and keep their own research beside the data. The MVP is read-only, needs only a Sleeper username, and runs on desktop and mobile.

It is the third Casazium plugin, after Forecast Journal and Tasklines, and follows their conventions: same build, lint, tests, CI, release process and licence (MIT). Like Forecast Journal it reads a public API with no accounts or keys.

- **Who it's for:** dynasty and keeper managers who already keep research in Obsidian.
- **Why:** Sleeper's app has no place for multi-season personal notes, and a December 2026 search of the community directory and GitHub found no Obsidian plugin for Sleeper.
- **Honest caveat:** demand is unproven. The first goal is a tool the author uses; the second is a prototype posted for feedback before any polish.

### Revision history

- **v4.5** (after 0.1.1): version 0.2 adds draft notes, the first post-MVP item; see "Version 0.2: draft notes". ADP is dropped from it because Sleeper's API has no ADP data.
- **v4.4** (Dataview check in milestone 7): the player's position is the `sleeper_position` property, not `position`, because Dataview drops any frontmatter property named `position` (Obsidian once used that key internally).
- **v4.3** (note writer in milestone 4): new file and folder names also drop `#`, `^`, `[` and `]`, because a file named with them can't be linked to; a new note's skeleton holds only `sleeper_type` and `sleeper_id`, and the writer adds the other owned properties straight after; when every name for a new note is taken, the last one is numbered.
- **v4.2** (live responses in milestone 2): roster `fpts_against` and `fpts_against_decimal` and the manager's `metadata.team_name` marked optional, because real responses leave them out (before any scored game, and when no team name is set); `league_season` described correctly, with `league_create_season` noted; the player file is about 15 MB, not 5 MB; the test league already has its week 1 schedule.
- **v4.1:** the league picker also offers the following season and an "Add league by ID or link" field, because a test showed Sleeper does not list a league under its creator's leagues until its draft is done; league `status` is not used for the season; the live test league is described.
- **v4** (second independent review): milestones reordered so each checkpoint only needs what is already built; "current season" defined per league; notes created only when their data arrived; one file-name collision rule for every note type; generic property names prefixed with `sleeper_`; IDs always quoted strings; dates in US Eastern time; duplicate notes handled; week range from the league's playoff settings; base views specified; username checked with a button; `minAppVersion` chosen explicitly.
- **v3** (first independent review): links follow moved notes; IDs unique per type; season folders and automatic rollover; plugin owns only its listed properties and marked region; partial-failure rule; auto-sync dropped; derivation rules and lifecycle added.
- **v2:** Forecast Journal and Tasklines conventions, Bases first, no per-sync property, cross-league player notes, previous week refreshed for stat corrections.

## Sleeper API

The Sleeper API is free for non-commercial use, read-only and needs no token, so the plugin never handles credentials. The base URL is `https://api.sleeper.app/v1`. Sleeper asks clients to stay under 1,000 calls per minute to avoid an IP block. The all-players file is about 15 MB, so it is cached and fetched at most once a day. All endpoints below were checked against [docs.sleeper.com](https://docs.sleeper.com/) in December 2026.

| Purpose | Endpoint | Fields used |
| --- | --- | --- |
| Find user | `GET /user/{username}` | `user_id`, `display_name` |
| User's leagues | `GET /user/{user_id}/leagues/nfl/{season}` | `league_id`, `name`, `season`, `previous_league_id` (may omit leagues: see below) |
| League settings | `GET /league/{league_id}` | `name`, `season`, `sport`, `roster_positions`, `scoring_settings.rec`, `settings.playoff_week_start`\*, `settings.playoff_teams`\* |
| Rosters | `GET /league/{league_id}/rosters` | `roster_id`, `owner_id`, `co_owners`\*, `players`, `starters`, `reserve`, `taxi`\*, `settings.wins/losses/ties/fpts/fpts_decimal`, `settings.fpts_against`\*, `settings.fpts_against_decimal`\* |
| Managers | `GET /league/{league_id}/users` | `user_id`, `display_name`, `metadata.team_name`\* |
| Matchups | `GET /league/{league_id}/matchups/{week}` | `roster_id`, `matchup_id`, `points`, `starters` |
| Transactions | `GET /league/{league_id}/transactions/{round}` | `type`, `status`, `created`, `roster_ids`, `adds`, `drops`, `draft_picks`, `waiver_budget`, `settings.waiver_bid` |
| Player database | `GET /players/nfl` | `first_name`, `last_name`, `position`, `team`, `injury_status` |
| Season and week | `GET /state/nfl` | `season`, `league_season`, `week`, `season_type` |
| League's drafts (0.2) | `GET /league/{league_id}/drafts` | `draft_id`, `season`, `type`, `status`, `created`, `settings.rounds`, `settings.teams` |
| Draft picks (0.2) | `GET /draft/{draft_id}/picks` | `player_id`, `roster_id`, `round`, `draft_slot`, `pick_no`, `is_keeper`, `metadata.first_name`, `metadata.last_name`, `metadata.position`, `metadata.amount`\* |
| Traded picks (0.2) | `GET /league/{league_id}/traded_picks` | `season`, `round`, `roster_id` (original team), `owner_id` (current team), `previous_owner_id` |

\* Optional: either not in Sleeper's docs but seen in real responses (`co_owners`, `taxi`, the playoff settings), or in the docs but left out of real responses (`fpts_against` and `fpts_against_decimal` until the league has scored games, `metadata.team_name` when the manager has set none). A missing value means empty, 0 for points against, the display name for a team name, or, for the playoff settings, the fallback in "Seasons".

**The leagues list leaves out leagues before their draft.** In December 2026 a newly created 2027 dynasty league was returned by `GET /league/{league_id}` while it was `pre_draft`, but not by its creator's `GET /user/{user_id}/leagues/nfl/2027` or `/2026`. Once its draft completed, it appeared in the 2027 list. The picker therefore never relies on that list alone (feature 2). Milestone 3 records this in AGENTS.md.

**A league's `status` is not the NFL calendar.** The same 2027 league became `in_season` as soon as its draft finished, while `state/nfl` was still in the 2026 regular season. League status in "Seasons" therefore comes only from `state/nfl` and the league's `season`, never from the league's own `status`.

**The live test league** (`SLEEPER_TEST_LEAGUE_ID`) is a 10-team PPR 2027 dynasty league with one human manager and nine teams without an owner, drafted in full (23 players per roster). It covers rosters, managers, orphan teams and the "Not started" status. Its week 1 schedule already exists (every matchup at 0 points), but it has no scored games, standings or transactions until the 2027 season; those are covered by fixtures built by hand in the documented format.

`round` in the transactions endpoint is the week. The docs list transaction types `trade` and `free_agent`; `waiver` and `commissioner` also occur in practice and are confirmed with a live test in milestone 6. An unknown type is listed with its raw type name, not dropped.

Every field the plugin reads is optional in `types.ts` (responses are untrusted JSON). The fields not marked \* are the ones a live test expects to find.

**Call count.** The first sync of a league makes about 40 calls: league, rosters, users, up to 18 weeks of matchups and up to 18 weeks of transactions. Later syncs make about 23: league, rosters, users, two weeks of matchups, and every week of transactions (the season's transaction note is rebuilt each time). Both are far below the limit. A concurrency cap of 4 requests plus retry with backoff on 429 and 5xx is enough.

## MVP features

The MVP is nine features. Each one is done when its acceptance criterion passes.

| # | Feature | Acceptance criterion |
| --- | --- | --- |
| 1 | Settings tab: Sleeper username with a **Check** button, notes folder (default `Sleeper`), and the last sync time | **Check** resolves the username and stores the `user_id`, or shows a clear error. Typing in the field makes no request. The last sync time shows in settings on desktop and mobile |
| 2 | League picker: list the user's NFL leagues for the season before `state/nfl` `league_season`, that season and the one after, grouped by season; choose one or more to track. An **Add league by ID or link** field takes a league ID or a pasted league address, checks it with `GET /league/{league_id}`, refuses a league whose `sport` isn't `nfl`, and shows its name and season before adding it | Chosen league IDs persist across restarts; between seasons the user can still pick last season's leagues; pasting `https://sleeper.com/leagues/<id>/…` or `https://sleeper.com/beta/leagues/<id>/…` adds a league the list does not show; an invite link (`sleeper.com/i/…`) or an unknown ID shows a clear error |
| 3 | Sync command ("Sync now", shown as "Fantasy Notes for Sleeper: Sync now"), a ribbon icon, a lock against two syncs at once, and the last sync time in the status bar on desktop | One run writes or updates all notes below and reports counts (created, updated, unchanged, errors, duplicates) in one notice |
| 4 | League and team notes: one note per league with scoring type, roster slots and a standings table linking each team; one note per team with manager, record, points for and against, and starters, bench, reserve and taxi as links | The league note links to every team note in standings order; each team note links to its league note and to every rostered player note |
| 5 | Player notes: one note per player rostered in a tracked league (never the full NFL list), shared across leagues and seasons, with position, NFL team, injury status and the teams that roster them | A player on teams in two tracked leagues lists both; the user's own text and property values are never changed |
| 6 | Matchup notes: one note per week with each pairing and its points | Every week in range gets a note; weeks before the previous one are written once (and recreated if deleted); the current and previous weeks are refreshed on each sync |
| 7 | Transaction notes: one log per league and season of completed trades, waiver claims, free-agent moves and commissioner moves, with date, teams, players, draft picks and FAAB | Each entry shows its date and who gave and got what |
| 8 | Cached player database with a 24-hour refresh limit | A second sync within 24 hours makes no request to `/players/nfl` |
| 9 | `Sleeper.base` in the notes folder with the three views in "Base views", plus a "Recreate base" command | Created on the first sync if missing and never changed after; Recreate keeps the old file as `Sleeper (old).base` (or `(old 2)`, and so on) |

All notes use frontmatter properties (schema below) so Bases and Dataview can query them without extra setup. No feature in the MVP writes anything back to Sleeper.

## Seasons

- **`state/nfl` fields.** `season` is the NFL season being played or last played. `league_season` is the active season for leagues: during the season it equals `season`, and in the offseason it moves one ahead (milestone 6 records when). `league_create_season`, the season new leagues are created for, moves earlier (it was already 2027 in December 2026) and is not used.
- **A league's season** is its own `season` field. "Current" always means the season of each tracked league, never a global value. A player's `rostered_by` and `sleeper_leagues` list the teams and leagues in the tracked leagues, whatever their seasons.
- **League status** decides which weeks are synced:

| Condition | Status | Weeks synced |
| --- | --- | --- |
| league season > `state.season` | Not started | none |
| league season = `state.season` and `season_type` is `pre` | Not started | none |
| league season = `state.season` and `season_type` is `regular` or `post` | In season | week 1 to `state.week` (capped at the last week) |
| league season < `state.season`, or = `state.season` and `season_type` is `off` | Over | week 1 to the last week |

- **The last week** is `playoff_week_start + ceil(log2(playoff_teams)) - 1`, capped at 18. If either setting is missing, it is 17. Milestone 6 confirms this and what `state.week` does during the NFL postseason with a live test, and records the result in AGENTS.md.

## Deriving values from the API

Sleeper does not provide several values directly. They are computed as follows.

- **League ID from pasted text:** trim it; if it is all digits, that is the ID; otherwise take the digits after `/leagues/` in a `sleeper.com` or `sleeper.app` address (with or without `/beta`). Anything else, including invite links, is rejected with a message saying to open the league and copy its address.
- **Team name:** the owner's `users[].metadata.team_name`, else their `display_name`. A roster with no `owner_id` is named `Team <roster_id>` and has manager `(none)`.
- **The user's team (`my_team`):** the roster whose `owner_id` is the user's `user_id`, or whose `co_owners` contains it. Empty if none.
- **Points:** `fpts + fpts_decimal / 100`, and the same for points against, rounded to two decimals.
- **Standings:** sorted by win percentage (`(wins + ties / 2) / games played`, 0 when no games are played), then points for, then `roster_id`. `sleeper_rank` is the 1-based position in that order; no two teams share a rank. This is the plugin's order and can differ from the league's own tiebreak or divisions; the league note says so in one line.
- **Scoring type:** from `scoring_settings.rec`: 1 is `ppr`, 0.5 is `half_ppr`, 0 or missing is `standard`, anything else is `custom`.
- **Roster slots:** `roster_positions` counted by slot, for example `QB 1, RB 2, WR 2, TE 1, FLEX 2, BN 6`.
- **Player name:** `first_name last_name`. Team defenses (position `DEF`, where the `player_id` is the team abbreviation) are named `<first_name> <last_name> Defense`, for example `Kansas City Chiefs Defense`.
- **NFL team name:** a built-in table of the 32 team abbreviations to full names. An unknown abbreviation is shown as is; a missing `team` is shown as "Free agent" and `nfl_team` is empty.
- **Injury status:** `injury_status` as given; null is shown in the body as "No injury reported" and stored as an empty property.
- **Position:** `position` as given, in the `sleeper_position` property; if missing, the property is empty and the body leaves it out.
- **Roster sections:** Starters are `starters` in slot order, with `"0"` shown as an empty slot. Reserve is `reserve`, Taxi is `taxi`, and Bench is every other player in `players`. Players in all four sections count as rostered.
- **Matchup pairings:** rosters with the same `matchup_id` play each other. A roster with a null `matchup_id` is listed as "No game" (a bye, or out of the playoffs). Playoff brackets are post-MVP.
- **Transactions:** only entries with `status: complete`. Dates come from `created` (milliseconds) converted to US Eastern time (`America/New_York`), written `YYYY-MM-DD`, so every device writes the same date. FAAB is `settings.waiver_bid` for waiver claims and `waiver_budget` for FAAB traded between teams. Players without a note are written as plain text, not links. Draft picks are written as `<season> round <n> (<original team>'s pick)`, with only an apostrophe after a name ending in s (`Hail Mary Heroes' pick`). Which round holds offseason transactions is confirmed with a live test in milestone 6 and recorded in AGENTS.md.

## Base views

`Sleeper.base` filters on `sleeper_type`, never on folder, so moved notes still appear.

| View | Filter | Columns | Group by | Sort |
| --- | --- | --- | --- | --- |
| Standings | `sleeper_type` is `team` | `team_name` as a link to the team note (a formula, `link(file.path, team_name)`), `manager`, `wins`, `losses`, `ties`, `points_for`, `points_against`, `sleeper_rank` | `sleeper_league` | `sleeper_rank` ascending |
| Players | `sleeper_type` is `player` and `rostered_by` is not empty | `sleeper_position`, `nfl_team`, `injury_status`, `rostered_by` | `sleeper_position` | file name |
| Injuries | `sleeper_type` is `player`, `rostered_by` is not empty, `injury_status` is not empty | `sleeper_position`, `nfl_team`, `injury_status`, `rostered_by` | `injury_status` | file name |

There is no transactions view: each league keeps its transactions in one note, so a view would show one row per season.

## Version 0.2: draft notes

Version 0.2 adds the first post-MVP item: a note for each draft, where each player was drafted, the future picks each team owns in dynasty leagues, and links from traded picks in the transaction log. Everything in the MVP rules above still holds: read-only, notes matched by ID, the plugin owns only its listed properties and marked region, and a note changes only when all its data arrived.

**No ADP.** Sleeper's API has no average draft position, and the plugin calls no other API, so draft notes show where each player went, not how that compares with ADP.

### Features

| # | Feature | Acceptance criterion |
| --- | --- | --- |
| 10 | Draft notes: one note per draft of each tracked league, once the draft has started, with its type, rounds and status and a table of every pick | Every pick made is listed in order with its pick number, team and player; a sync during a draft adds the new picks; a complete draft's note is unchanged by later syncs |
| 11 | Where a player was drafted: each player note lists the drafts in tracked leagues that picked them | A player drafted in two tracked leagues lists both picks; a player never drafted shows no draft line |
| 12 | Future picks on team notes, for dynasty leagues: the picks each team owns for the seasons ahead, and which of its own it has traded away | A traded pick shows on the new owner's note with the original team named, and as traded away on the original team's note |
| 13 | Traded picks in the transaction log link the original team's note | `2028 round 1 (Hail Mary Heroes' pick)` links Hail Mary Heroes' team note |

### API notes

- A league can have more than one draft (docs: "especially dynasty leagues"); `/league/{league_id}/drafts` lists them, most recent first. A renewed dynasty league has its own league ID and its own drafts (usually the rookie draft).
- The docs show a pick's `roster_id` as a string; the live test league returns a number. Both are accepted.
- `metadata.amount`\* is the auction price. It is not in the docs; it is shown only when present.
- `settings.type`\* on the league (2 means dynasty) and `settings.draft_rounds`\* (rounds in future drafts) are not in the docs but are in live responses. Without them a league is treated as not dynasty, and its team notes show only traded picks.
- `traded_picks` holds only picks that changed hands. A pick that is not listed belongs to its original team.
- Milestone D1 records in AGENTS.md: the drafts list, picks and traded picks for the test league, and whether a renewed league lists its rookie draft before it starts.

### Deriving values

- **Which drafts get a note:** every draft in a tracked league's drafts list whose `status` is `drafting` or `complete`. A `pre_draft` draft has no picks yet and gets no note.
- **Pick label:** `<round>.<nn>`, with `nn` the pick within the round (`pick_no` minus `(round - 1) × teams`, two digits), and the overall `pick_no`. For example, pick 13 in a 10-team draft is `2.03`.
- **Picking team:** the pick's `roster_id`, named by the team-name rule. A pick with no `roster_id` is shown as `Team ?`.
- **Player:** a link to the player note if one exists, otherwise plain text with the name from the player cache, falling back to the pick's `metadata.first_name` and `metadata.last_name`, then the `player_id`. Draft notes never create player notes: those are still only for rostered players.
- **Keepers:** a pick with `is_keeper` true is marked `(keeper)`.
- **Future seasons:** for a dynasty league, the three seasons after the league's season (Sleeper's usual trading window), plus any later season that appears in `traded_picks`. Rounds are 1 to `settings.draft_rounds`; without that setting, only traded picks are listed. If the league's own season's draft has not started, that season is included too.
- **Who owns a future pick:** the `owner_id` of its entry in `traded_picks` (matched on `season`, `round` and `roster_id`), otherwise the original team.

### Note formats

| Note type | Default path | Owned properties |
| --- | --- | --- |
| Draft | `<folder>/<season>/<league>/Draft.md`; a league's second draft is `Draft 2.md`, and so on, numbered by `created` | `sleeper_type: draft`, `sleeper_id` (`<draft_id>`), `sleeper_league` (link), `sleeper_season`, `draft_type` (`snake`, `linear`, `auction` or as given), `draft_status`, `sleeper_rounds`, `sleeper_count` (picks made) |

- **Draft note body:** one line with the type, teams, rounds and status, then a table per round: pick label, overall pick, team (link), player (link or text), position, and, for an auction, the price.
- **Player note:** the generated region adds one line per pick, `Drafted <round>.<nn> (<pick_no> overall) by <team> in <draft note link>`, oldest season first. No new property.
- **Team note:** the generated region adds a **Draft picks** section, for a dynasty league, or in any league for a team with traded picks: by season, the rounds the team owns (`round 1, round 2 (Hail Mary Heroes' pick)`), then `Traded away:` its own picks now owned by others, with the new owner. Each team is linked. No new property.
- **Base:** unchanged. A sync never changes an existing `Sleeper.base`.

### Data each note needs (additions)

| Note | Also needs |
| --- | --- |
| Draft | that draft's picks, the league's users and rosters, player cache |
| Player | the drafts list and the picks of every started draft, in every tracked league |
| Team | the league's drafts list and traded picks (fetched for every league, because a league that isn't dynasty still lists traded picks) |
| Transactions | nothing new: the original team is already known |

A failed drafts request therefore leaves player notes, and that league's team notes, unchanged for that sync, just as a failed rosters request does, and the notice names it.

**Call count:** each sync adds, per league, one drafts list, one picks request per started draft, and one traded picks request: usually 3 more calls a league.

### Milestones

Each on a feature branch with a pull request, ending with build, lint, tests and a summary, and stopping for review.

- **D1. API and derivations.** Typed wrappers and types for the three endpoints, recorded fixtures from the test league (anonymised) and hand-made ones for an auction, keepers, a draft in progress and traded future picks, live checks, and the pure rules above in `src/sleeper/drafts.ts`. Checkpoint: `npm test` covers every rule in "Deriving values" above, and `npm run test:live` passes.
- **D2. Draft notes and player lines** (features 10 and 11). Checkpoint: in the test vault, the test league's draft note lists all its picks, player notes say where they were drafted, and a second sync writes nothing.
- **D3. Future picks and transaction links** (features 12 and 13), README, VERIFY.md and CHANGELOG. Checkpoint: hand-made traded picks show on both teams' notes; a transaction's traded pick links its original team. Then a 0.2.0 release through RELEASE.md.

### Checklist (0.2)

- [x] A draft in progress gets its new picks on the next sync; a finished draft's note is not written again.
- [x] A drafted player who was later dropped appears in the draft note as plain text, and no player note is created for them.
- [x] A league with two drafts gets `Draft.md` and `Draft 2.md`, matched by `draft_id` after either is renamed.
- [x] If the drafts request fails, no player note changes, draft notes are unchanged, and the notice names the error.
- [x] A non-dynasty league's team notes show no Draft picks section unless a pick was traded.
- [x] A user's text and properties in draft notes survive a sync, like every other note.

## Post-MVP and non-goals

These are deliberately left out of version 0.1 so the first release stays small.

**Post-MVP, in rough priority order**

1. Draft notes: specified for 0.2 in "Version 0.2: draft notes" (without ADP, which Sleeper doesn't provide).
2. History before install: sync seasons before the plugin was first used.
3. More Bases views (points by position, trade history, which may need one note per transaction).
4. Playoff brackets from Sleeper's bracket endpoints.
5. Trending adds and drops from Sleeper's trending endpoint.
6. Automatic sync (on startup or on a schedule during game days).
7. Other sports (NBA, MLB, NHL) through the same endpoints.
8. Forecast Journal tie-in: let a forecast link to a player note.

**Non-goals**

- Any write action: lineup changes, waiver claims, trade offers.
- Support for ESPN, Yahoo or other platforms.
- Projections, rankings or start/sit advice.
- Custom charts. Users get queryable notes; visuals come from other plugins.
- Translations in 0.1 (Tasklines' string table can be adopted later if there is demand).

## Architecture

The plugin is TypeScript built with esbuild, set up like Forecast Journal (see "Project setup"). It uses Obsidian's `requestUrl` with `throw: false` for all HTTP, which avoids CORS problems and works on mobile. Data flows one way: Sleeper API, then a client, then a sync engine, then note renderers, then the vault.

```text
src/
  main.ts            plugin entry: commands, ribbon icon, status bar, sync lock
  settings.ts        settings tab, Check button and saved data types
  sleeper/
    client.ts        typed fetch wrappers, concurrency cap, retry on 429/5xx
    types.ts         API response types (every field optional: untrusted JSON)
    playerCache.ts   trimmed players/nfl cache with a 24-hour refresh limit
    nflTeams.ts      abbreviation to full team name
    derive.ts        team names, standings, scoring type, roster sections, pairings (pure)
    seasons.ts       league status and weeks to sync (pure)
  sync/
    syncEngine.ts    one sync run: fetch, resolve files, render, write; returns counts and errors
    rollover.ts      follow previous_league_id into a new season (pure)
    render/          league.ts, team.ts, player.ts, matchup.ts, transaction.ts (pure)
    base.ts          Sleeper.base content, ensureBase and recreateBase
  vault/
    index.ts         (sleeper_type, sleeper_id) to file, built once per sync, updated in the run
    noteWriter.ts    replace the generated region, merge owned properties, write only on change
    sections.ts      find and replace the generated region (pure)
    paths.ts         folder and file name rules, sanitising, collisions (pure)
    links.ts         property and body links, display-text cleaning (pure apart from the two Obsidian calls)
tests/
  unit/              unit tests with recorded API fixtures and a fake vault
  live.test.ts       opt-in checks against the real API (npm run test:live)
  fixtures/          recorded responses
```

### How a sync runs

1. **Lock.** If a sync is already running, show "Sync already running" and stop.
2. **Fetch.** Get `state/nfl`, apply season rollover (see "Lifecycle"), then fetch each tracked league's settings, users, rosters, matchups and transactions, and the player cache if older than 24 hours. Record which fetches failed.
3. **Index.** If the metadata cache has not finished indexing since Obsidian started, wait for its `resolved` event (at most 10 seconds, then go on). Build a map from (`sleeper_type`, `sleeper_id`) to file from the frontmatter of every markdown file in the vault.
4. **Decide.** From "Data each note needs", work out which notes can be rendered this sync. Notes whose data failed are left out entirely: they are neither created nor changed.
5. **Resolve files.** For every note to be rendered, find it in the index or create it at its default path with the skeleton below, and add it to the index straight away. This pass finishes before any note is rendered, so every link target exists and a player in two leagues never gets two notes.
6. **Render and write.** Render each note and write it through the note writer.
7. **Report.** One notice with counts, duplicates and any errors, and the last sync time saved.

A newly created note's skeleton is: its `sleeper_type` and `sleeper_id` properties (the writer adds the other owned properties when step 6 writes the note), a blank line, `<!-- sleeper:generated -->`, `<!-- sleeper:end -->`, a blank line, `## My notes`, and a blank line. Step 6 then fills the region.

### Design rules

- **What the plugin owns.** In each note it owns only (a) the frontmatter properties listed for that note type below and (b) the text between `<!-- sleeper:generated -->` and `<!-- sleeper:end -->`. The values of every other property, tags, the **My notes** section and any text outside the markers belong to the user and are kept. Because `processFrontMatter` rewrites the frontmatter block, the formatting of the user's properties (quoting, key order, YAML comments) may be normalised; their values never change.
- **Missing markers.** If a user deletes the markers, the plugin stops writing that note's body, still updates its owned properties, and lists the note in the sync notice.
- **Write only on change, body first.** The writer first compares the generated region with the new text and, only if it differs, replaces it with `Vault.process`. It then compares each owned property with its computed value and, only if one differs, calls `FileManager.processFrontMatter`. Both calls are awaited in that order. A sync with no new data writes no files.
- **Matching.** Notes are found by the pair (`sleeper_type`, `sleeper_id`), never by file name or path. Each `sleeper_id` is unique within its type: league `<league_id>`, team `<league_id>:<roster_id>`, player `<player_id>`, matchup `<league_id>:<week>`, transactions `<league_id>`.
- **Types.** `sleeper_id` is always a quoted string (league IDs are about 18 digits, too large for a number). `sleeper_season`, `sleeper_week`, `wins`, `losses`, `ties`, `points_for`, `points_against`, `sleeper_rank`, `sleeper_teams` and `sleeper_count` are numbers.
- **Duplicates.** If two files have the same (`sleeper_type`, `sleeper_id`), for example after Obsidian Sync from two devices or a copied note, the one with the oldest creation time is used. The others are never written to, and the sync notice lists them.
- **Links.** Links point at the file the index found, wherever the user moved it. In properties they are written as `"[[<linktext>|<display name>]]"`, with the linktext from `MetadataCache.fileToLinktext` (the shortest unique link). In the body they are made with `FileManager.generateMarkdownLink`, so they follow the user's link settings and may be wikilinks or markdown links. Display names come from user-entered team and league names, so the characters `|`, `[`, `]`, `#` and `^` are removed from them.
- **No renames.** The plugin never renames or moves a note after creating it. When a manager renames their team, the note keeps its file name and its `team_name` property and generated text change.
- **New file names.** Names are sanitised for the file system and for links (characters `\ / : * ? " < > |`, and `# ^ [ ]`, which break a link to the file, removed, runs of spaces squeezed, leading and trailing dots and spaces trimmed). If the result is empty, the name is `<sleeper_type> <sleeper_id>` with `:` replaced by `-`. If the default path already holds a different note, a player is created as `<name> (<position>).md` and then `<name> (<player_id>).md`; any other note as `<name> (<sleeper_id>).md` with `:` replaced by `-`. If that is taken too, it is numbered: `<name> (<sleeper_id>) 2.md`, and so on. Paths are compared ignoring case. The same rule applies to folders: a league folder that clashes with another league of the same name in that season becomes `<league> (<league_id>)`. Existing files are never renamed.
- **Player notes are never deleted.** When a player leaves every tracked roster, `rostered_by` and `sleeper_leagues` become empty lists and the generated text says the player is not rostered in a tracked league.
- **Partial failure.** One failed request never aborts a sync; errors are collected into the one notice. A note is created or changed only when all its data arrived. If any tracked league's rosters or users fail, no player note is created or changed in that sync, so no player is wrongly shown as dropped.
- **`Sleeper.base`.** Created on the first sync if missing and never touched after. "Recreate base" renames the existing file to `Sleeper (old).base` (or `(old 2)`, and so on) and writes a fresh one; Forecast Journal's `recreateBase` does the same and can be adapted.
- **Player cache.** A separate JSON file in the plugin's folder, trimmed to the fields the plugin uses. It never goes into `data.json`.
- **Network.** No analytics, no telemetry, and no network calls except to `api.sleeper.app`. Typing in settings never makes a request.
- **Mobile.** No Node APIs in `src/`, no regex lookbehind, `isDesktopOnly: false`. The status bar does not show on mobile, so the last sync time is also in settings.
- **Startup.** `onload` registers the commands, ribbon icon and settings tab and does nothing else.

### Data each note needs

| Note | Created or changed only when these arrived |
| --- | --- |
| League | league settings, users, rosters |
| Team | league settings, users, rosters, player cache |
| Player | users and rosters of every tracked league, player cache |
| Matchup | that week's matchups, users, rosters |
| Transactions | every synced week's transactions, users, rosters, player cache |

## Lifecycle

- **First run.** With no checked username, "Sync now" opens the settings tab with a notice. With a username but no tracked leagues, it opens the league picker.
- **Season rollover.** At each sync, if `state/nfl` `league_season` is newer than a tracked league's season, the plugin fetches the user's leagues for `league_season`. A league whose `previous_league_id` is the tracked league replaces it in tracking, and the notice says so. Until the league is renewed in Sleeper, the old one stays tracked and its rosters still count for players. The old season's notes stay where they are and are no longer refreshed once replaced.
- **Leagues added by ID.** They are synced like any other league. The user does not have to be a member; `my_team` is then empty. Rollover looks for the next season's league in the user's leagues list, so a league that list does not show cannot be followed automatically: when its successor is not found after `league_season` moves on, the sync notice says to add next season's league by ID.
- **Untracking a league.** Its notes stay and are no longer refreshed. On the next sync its teams drop out of players' `rostered_by`.
- **Changing the username.** Tracked leagues are cleared and the picker opens after the new name is checked. Existing notes stay.
- **Changing the notes folder.** New notes are created in the new folder. Existing notes are found by ID wherever they are and are not moved.
- **Sync while syncing.** Refused with a notice.

## Note formats and frontmatter

Every generated note carries `sleeper_type` and `sleeper_id`. Property names use snake\_case. Generic names that users are likely to have already (`league`, `season`, `week`, `count`, `rank`, `teams`, `position`) carry a `sleeper_` prefix so they do not clash with the user's own properties or their types. List properties are YAML lists so Bases treats them as lists. `<folder>` is the notes folder setting, `Sleeper` by default. The properties below are the ones the plugin owns.

| Note type | Default path | Owned properties |
| --- | --- | --- |
| League | `<folder>/<season>/<league>/<league>.md` | `sleeper_type: league`, `sleeper_id`, `league_name`, `sleeper_season`, `scoring`, `roster_slots`, `sleeper_teams` (count), `my_team` (link) |
| Team | `<folder>/<season>/<league>/Teams/<team>.md` | `sleeper_type: team`, `sleeper_id`, `sleeper_league` (link), `sleeper_season`, `team_name`, `manager`, `wins`, `losses`, `ties`, `points_for`, `points_against`, `sleeper_rank` |
| Player | `<folder>/Players/<name>.md` | `sleeper_type: player`, `sleeper_id`, `sleeper_position`, `nfl_team`, `injury_status`, `rostered_by` (list of links), `sleeper_leagues` (list of links) |
| Matchup | `<folder>/<season>/<league>/Matchups/W<nn>.md` | `sleeper_type: matchup`, `sleeper_id`, `sleeper_league` (link), `sleeper_season`, `sleeper_week`, `pairings` (number of games) |
| Transactions | `<folder>/<season>/<league>/Transactions.md` | `sleeper_type: transactions`, `sleeper_id`, `sleeper_league` (link), `sleeper_season`, `sleeper_count` (number of entries) |

A matchup note's body holds a table of each pairing with both teams linked and their points.

A newly synced player note looks like this. The example is illustrative: real IDs and names come from the API, property links use the shortest unique linktext, and body links follow the user's link settings.

```markdown
---
sleeper_type: player
sleeper_id: "4046"
sleeper_position: QB
nfl_team: KC
injury_status:
rostered_by:
  - "[[Team Casazza|Team Casazza]]"
sleeper_leagues:
  - "[[Dynasty Bros|Dynasty Bros]]"
---

<!-- sleeper:generated -->
**QB, Kansas City Chiefs.** No injury reported.
Rostered by [[Team Casazza|Team Casazza]] in [[Dynasty Bros|Dynasty Bros]].
<!-- sleeper:end -->

## My notes

```

## Project setup

The repo lives at `/Volumes/sidecar/Projects/fantasy-notes-for-sleeper`. The author creates the GitHub repo `casazium/fantasy-notes-for-sleeper`, adds it as the `origin` remote, and reviews and merges every pull request; Claude Code opens the pull requests and never merges them.

Copy the setup from `/Volumes/sidecar/Projects/obsidian-forecast-journal`, not from `obsidian-sample-plugin`:

- `esbuild.config.mjs`, `tsconfig.json`, `version-bump.mjs`, `.npmrc`, `.gitignore`.
- `eslint.config.mjs` with `eslint-plugin-obsidianmd`. Lint must report no warnings: it uses the same rules as the directory's review.
- `tests/run.mjs`, `tests/register.mjs`, `tests/loader.mjs` and `tests/obsidian-shim.ts`: Node's test runner on `.ts` files, `npm test` offline, `npm run test:coverage` with thresholds, `npm run test:live` for the real API. UI files are left out of coverage and checked by hand.
- `.github/workflows/ci.yml` (lint, build, coverage on Node 22) and `release.yml`.
- `manifest.json`: id `fantasy-notes-for-sleeper`, name `Fantasy Notes for Sleeper`, author `Casazium`, authorUrl `https://github.com/casazium`, `isDesktopOnly: false`, and `minAppVersion: "1.10.3"`. That is the first public Obsidian whose Bases supports group-by, which the base uses; requiring it means the plugin needs no version checks. (Forecast Journal instead allows 1.8.7 and turns its base commands on only from 1.10.3.) Licence MIT.
- An `AGENTS.md` in the style of `/Volumes/sidecar/Projects/Tasklines/AGENTS.md` (commands, rules that must hold, file layout), a `RELEASE.md` for batched, tested releases, and a `VERIFY.md` of manual checks in a test vault.
- Live tests read the Sleeper account to test against from `SLEEPER_TEST_USERNAME` and `SLEEPER_TEST_LEAGUE_ID`, and skip with a message when they are unset. The author sets both before milestone 2.

## Build milestones

Claude Code should work through these in order, each on a feature branch with a pull request the author merges once CI passes, and stop at each checkpoint for review. Each milestone ends with a passing build, lint and tests. From milestone 3 on, each also ends with a short demo against a real Sleeper league in a test vault.

1. **Scaffold.** Copy the Forecast Journal setup above, set the plugin ID and name, and write AGENTS.md, RELEASE.md and an empty VERIFY.md. Checkpoint: CI passes and the plugin loads in a test vault with an empty settings tab.
2. **API client and derivations.** Typed wrappers, the concurrency cap, retry on 429 and 5xx, recorded fixtures, the live tests, `nflTeams.ts`, `derive.ts` and `seasons.ts`. Checkpoint: `npm test` passes offline, including every rule in "Seasons" and "Deriving values from the API", and `npm run test:live` passes.
3. **Settings, league picker and sync shell** (features 1 and 2, and feature 3 without any notes). The Check button, the picker with its season fallback, "Sync now", the ribbon icon, the lock, the notice and the last sync time. Checkpoint: a username is checked, leagues can be chosen from the list or added by ID or link (tested with `SLEEPER_TEST_LEAGUE_ID`), the leagues-list finding above is recorded in AGENTS.md, the first-run behaviour in "Lifecycle" works, and "Sync now" fetches every tracked league and reports counts of zero notes.
4. **Note writer and index** (no new feature). Index with duplicate handling, file resolution, the skeleton, generated-region replacement, owned-property merge, links and file names. Tested against a fake vault in `tests/unit`, like Tasklines' `tests/fake-vault.ts`. Checkpoint: in the fake vault, a user's own property, tag and **My notes** text survive a re-render; a moved note keeps working links; a second render writes nothing; duplicates are reported and left alone.
5. **Leagues, teams, players and the base** (features 4, 5, 8 and 9). Checkpoint: in a test vault, the league note shows standings linking its teams, the base's Standings, Players and Injuries views work, a player on two tracked leagues shows both, and a second sync writes no files.
6. **Matchups and transactions** (features 6 and 7). Checkpoint: a full season of weeks is written, re-sync refreshes only the current and previous weeks, and the live checks in "Seasons" and "Sleeper API" (last week, postseason `state.week`, offseason transaction round, `waiver` and `commissioner` types) are recorded in AGENTS.md.
7. **Lifecycle and polish.** Season rollover, untracking, username and folder changes, notices, Android and iPhone checks, README with screenshots, the listing folder, and two Dataview example queries in the README. Checkpoint: a clean-install walkthrough works on desktop and mobile, recorded in VERIFY.md.
8. **Release prep.** Version 0.1.0, `versions.json`, a GitHub release with `main.js`, `manifest.json` and `styles.css` from the release workflow, and the community directory submission.

## Testing and release checklist

- [x] Unit tests cover the client, every rule in "Seasons" and "Deriving values from the API" (including standings with zero games and tied records), the generated-region and property merge, renderers, links (display names with `|`, `]`, `#`), and file names (names with `/`, `:`, apostrophes, names that sanitise to empty, and namesakes of every note type).
- [x] A sync run twice in a row writes no files the second time.
- [x] A property and a tag the user added to a generated note keep their values after a sync, including a user property named `league` or `season`.
- [x] Renaming or moving a generated note does not create a duplicate, and links to it still work after the next sync.
- [x] Two files with the same `sleeper_id` are reported in the notice and only the oldest is written.
- [x] A team renamed in Sleeper keeps its note file and updates `team_name`.
- [x] A player rostered in two tracked leagues has one note listing both teams, including on the first sync.
- [x] Dropping a player from every tracked roster keeps their note with empty `rostered_by` and `sleeper_leagues`; a sync never creates a note for a free agent.
- [x] If one league's rosters fail to load, no player note is created or changed and the notice names the error.
- [x] Two leagues, or two teams in one league, with the same name get separate notes and unambiguous links.
- [x] A stat correction to last week's score is picked up on the next sync.
- [x] The current week's matchup note exists before its games are played.
- [ ] Between seasons, before the league is renewed, players still show as rostered and the picker still lists last season's leagues.
- [ ] A league renewed for a new season is followed automatically, and the old season's notes stay unchanged.
- [x] A league with no matchups yet (preseason or offseason) syncs without errors.
- [x] When a request fails mid-sync, notes whose data failed are neither created nor changed, and one error notice is shown.
- [x] Transaction dates are the same on devices in different time zones.
- [x] A second "Sync now" during a sync is refused with a notice.
- [x] Typing a username in settings makes no request; only **Check** does.
- [x] A league missing from the user's leagues list can be added by its ID or address and syncs normally; an invite link is rejected with a clear message.
- [x] A league added by ID whose successor cannot be found after the season changes is named in the notice, not silently dropped.
- [x] An existing `Sleeper.base` is never changed by a sync; "Recreate base" keeps the old one as a copy.
- [x] `data.json` stays small; the player cache is its own file.
- [x] The plugin works on Obsidian mobile, and the last sync time shows in settings there.
- [x] A vault with 5,000 or more notes does not slow startup; the plugin does no work on load.
- [x] `npm run lint` reports no warnings (no `innerHTML`, clean unload, directory rules).
- [x] README covers install, setup, note formats, which properties the plugin owns, the base, and two Dataview example queries.

Audited for 0.1.0 on 2026-12-08: each ticked item is covered by a unit test named after it, a manual check recorded in VERIFY.md, or both (VERIFY.md's "Checklist audit" lists which). The two open items pass their unit tests on recorded and hand-made responses, but wait for a real renewed league (February 2027 at the earliest), because Sleeper lists a renewed league only after its draft.

## Risks

| Risk | Impact | Plan |
| --- | --- | --- |
| Demand is unproven | Time spent on a tool few use | Build for personal use first; post a prototype for feedback before polishing |
| API changes or rate limits tighten | Sync breaks | All calls in `client.ts`; live tests catch drift; cache aggressively; retry with backoff |
| Undocumented fields (`co_owners`, `taxi`, playoff settings) disappear | Wrong team, roster or week data | Treated as optional with stated fallbacks; live tests watch them |
| Seasonal use (September to January) | Low activity off-season | Keep maintenance light; rollover keeps dynasty leagues working year to year |
| Large player file (about 15 MB) on mobile | Slow first sync | Fetch once, keep a trimmed cache, refresh at most daily |
| Users edit generated notes | Lost edits or duplicates | The plugin owns only its listed properties and marked region; matching by ID; duplicates reported, not written |
| Sleeper branding and terms | Listing risk | Use the name descriptively only. Sleeper's API is free for non-commercial use, so the plugin stays free with no paid tier. Check the terms again before the directory submission |

## Decisions

- Name: Fantasy Notes for Sleeper ("Sleeper Sync" could be mistaken for one of Sleeper's own products). Repo `casazium/fantasy-notes-for-sleeper`, licence MIT.
- Player notes only for players rostered in a tracked league, not the full NFL list. Notes for dropped players are kept.
- Each league gets its own note with settings and standings.
- Season folders, with renewed dynasty leagues followed automatically.
- The plugin owns only its listed properties and the marked region of each note.
- No automatic sync in the MVP.
- Generic property names carry a `sleeper_` prefix.
- Dates are written in US Eastern time.
- With duplicate notes, the oldest file wins.
- No transactions view in the base for the MVP.
- `minAppVersion` 1.10.3, with no version checks in code.
- Leagues can be added by ID or link, because Sleeper's leagues list can leave leagues out.

## Kickoff prompt for Claude Code

The author creates the GitHub repo and sets `SLEEPER_TEST_USERNAME` and `SLEEPER_TEST_LEAGUE_ID` first. Then paste this into Claude Code in `/Volumes/sidecar/Projects/fantasy-notes-for-sleeper`, where this file is saved as `PROPOSAL.md`.

```text
Build Fantasy Notes for Sleeper, the Obsidian plugin described in PROPOSAL.md.

Rules:
- Follow the milestones in order, each on a feature branch with a pull request. After each one, run build, lint and tests, summarize what changed, and stop for my review. I merge the pull requests; never merge them yourself.
- Copy the project setup from /Volumes/sidecar/Projects/obsidian-forecast-journal as listed under "Project setup". Model AGENTS.md, RELEASE.md and VERIFY.md on /Volumes/sidecar/Projects/Tasklines. No runtime dependencies unless you justify them.
- Use Obsidian's requestUrl for all HTTP. Only call https://api.sleeper.app/v1.
- The endpoints and rules in PROPOSAL.md were checked against docs.sleeper.com. Fields marked * are undocumented and optional. If a live response lacks a field that is not marked *, or otherwise disagrees with the proposal, stop and tell me.
- The plugin owns only the properties listed for each note type and the text between its markers. Keep every other property value and all text outside the markers. Match notes by sleeper_type and sleeper_id, never by file name. Write only when something changed.
- Keep the MVP scope exactly as listed. Put anything else in a TODO.md instead of building it.
- Unit tests use recorded API fixtures and never hit the live API; live checks go only in tests/live.test.ts behind npm run test:live.

Start with milestone 1.
```
