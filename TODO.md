# TODO

Ideas and work outside the MVP in PROPOSAL.md. They are not built until the MVP is released. PROPOSAL.md's "Post-MVP" list is the starting order.

## Other sports (NBA)

Sleeper also runs basketball leagues (and League of Legends esports leagues, `lcs`). Its API docs list `nba` for `GET /state/<sport>`, but for the leagues and drafts endpoints they say "We only support \"nfl\" right now." So an NBA league would rest on undocumented behaviour throughout.

Before it could go in PROPOSAL.md as a version of its own:

- **A real NBA league to test against.** Record its responses (league, users, rosters, matchups, transactions, drafts, `state/nba`, `players/nba`) and check live which endpoints work for `nba`, as milestone D1 did for drafts.
- **Seasons:** an NBA season runs from October to April and crosses a calendar year. Season numbering, rollover, the last-week formula and `state.week` all assume the NFL calendar.
- **Scoring:** many basketball leagues are head-to-head categories, not points. Matchup notes, standings and the points properties would need another shape.
- **Teams and positions:** NBA team names, positions (G, F, C, UTIL) and injury statuses, and a second player database in the cache.
- **Notes:** each note's `sleeper_type` and paths would need the sport, so NFL and NBA notes don't share a folder or a `Sleeper.base` view by accident.

## Smaller player download

`GET /players/nfl?active=true` is about 20% smaller (2.1 MB instead of 2.6 MB on the wire; see "Findings about the Sleeper API" in AGENTS.md). Not worth it yet: a rostered player who goes inactive mid-season would drop out of the cache. If it's revisited, keep any rostered player missing from the active list by falling back to the previous cache or a full download, and check against real in-season leagues first, not only the test league.
