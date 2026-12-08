# Changelog

The release workflow uses the section headed with the release's version (for example `## 0.1.0`) as its notes.

## Unreleased (0.2.0)

- **Draft notes:** one note per draft in your tracked leagues once it has started, with every pick by round: pick, team, player, position, keepers, and the price in an auction. A draft in progress gains its new picks at each sync.
- **Player notes** say where tracked leagues drafted the player, linking the draft note.
- **Team notes** list the team's draft picks for the coming seasons in dynasty leagues, with picks from other teams named and picks traded away; in other leagues, only traded picks.
- **Transactions:** a traded pick links its original team's note.
- Each sync reads each league's drafts and traded picks: about 3 more requests a league.

## 0.1.1

- The base's Standings view links each team to its note. A sync never changes an existing base, so run **Recreate base** to get the new view (your old base is kept as `Sleeper (old).base`).
- Transactions: a draft pick of a team whose name ends in s reads "Heroes' pick", not "Heroes's pick".
- Settings: with your username checked and no leagues, the hint asks you to choose leagues instead of checking the username again.

## 0.1.0

First release.

- Sync your Sleeper fantasy football leagues into Markdown notes: one per league (scoring, roster slots, standings), team (record, rank, points, roster), player (position, NFL team, injury status, who rosters them) and week (each game and its points), and a transaction log per league and season (trades, waiver claims, free-agent and commissioner moves, with picks and FAAB).
- A ready-made `Sleeper.base` with Standings, Players and Injuries views, and a **Recreate base** command.
- Your own text, tags and properties are kept: the plugin writes only between its markers and its own properties, finds notes by ID so you can rename and move them, and writes a file only when something changed.
- Settings: check your username, choose leagues from last season, this season and next, or add one by ID or link.
- New seasons: renewed leagues are followed into the new season.
- Read-only, needing only your Sleeper username. Talks only to Sleeper's public API; the player list is downloaded at most once a day.
- Desktop and mobile.
