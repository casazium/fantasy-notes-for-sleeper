# Changelog

The release workflow uses the section headed with the release's version (for example `## 0.1.0`) as its notes.

## 0.1.0

First release.

- Sync your Sleeper fantasy football leagues into Markdown notes: one per league (scoring, roster slots, standings), team (record, rank, points, roster), player (position, NFL team, injury status, who rosters them) and week (each game and its points), and a transaction log per league and season (trades, waiver claims, free-agent and commissioner moves, with picks and FAAB).
- A ready-made `Sleeper.base` with Standings, Players and Injuries views, and a **Recreate base** command.
- Your own text, tags and properties are kept: the plugin writes only between its markers and its own properties, finds notes by ID so you can rename and move them, and writes a file only when something changed.
- Settings: check your username, choose leagues from last season, this season and next, or add one by ID or link.
- New seasons: renewed leagues are followed into the new season.
- Read-only, needing only your Sleeper username. Talks only to Sleeper's public API; the player list is downloaded at most once a day.
- Desktop and mobile.
