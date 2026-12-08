# Test fixtures

Responses from the Sleeper API for the unit tests. The unit tests never call the real API.

- `recorded/`: real responses recorded on 2026-12-07 from the live test league (a 10-team PPR 2027 dynasty league, drafted, one human manager and nine teams without an owner). Identifying values were replaced: the league, user, draft and message IDs, the username and display name, and the league name. The user response keeps only its public fields. `players.json` is `/players/nfl` cut down to the 230 rostered players, with every field. `transactions-1.json` is empty: the league has no transactions until 2027.
- `built/`: written by hand in the shape of the documented responses, because the test league has no scored games, standings or transactions yet. A 4-team league in the 2026 season with games played, co-owners, a team without an owner, a bye, and one transaction of each type. When a real league with game data is available, record its responses into `recorded/` and check these against them.
