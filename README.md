# Fantasy Notes for Sleeper

Sync your [Sleeper](https://sleeper.com) fantasy football leagues into plain Markdown notes: one note per league, team, player and week, and a transaction log per season. A ready-made `Sleeper.base` adds standings, players and injuries tables. Write your own research in the same notes; a sync never touches it.
Read-only: it needs only your Sleeper username, with no account, password or API key.

![A league note with its standings, beside the base's Standings view](docs/league.png)
<sub>Screenshots use a made-up league.</sub>

## Install

- **Community plugins**: search for "Fantasy Notes for Sleeper" in *Settings → Community plugins → Browse*, then install and enable it.
- **Beta versions, with BRAT**: install the [BRAT](https://github.com/TfTHacker/obsidian42-brat) plugin, choose *Add beta plugin* → `casazium/fantasy-notes-for-sleeper`, then enable *Fantasy Notes for Sleeper* in *Community plugins*.
- **Manually**: download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/casazium/fantasy-notes-for-sleeper/releases/latest) into `<vault>/.obsidian/plugins/fantasy-notes-for-sleeper/`, then enable *Fantasy Notes for Sleeper* in *Community plugins*.

Requires Obsidian 1.10.3 or later. Desktop and mobile.

## Set up

1. In the plugin's settings, enter your Sleeper username and press **Check**. Nothing is sent to Sleeper until you do.
2. The league picker opens with your leagues for last season, this season and next. Choose the ones to sync. A league the list doesn't show (Sleeper leaves a league out until its draft is done) can be added with **Add league by ID or link**: paste its ID or its address from the Sleeper website, such as `https://sleeper.com/leagues/<id>/…`. Invite links don't work.
3. Run **Sync now** from the command palette or the ribbon icon. Each sync shows one notice with how many notes were created, updated and unchanged, and any errors.

The notes go in the **Notes folder** setting (`Sleeper` by default). The settings and, on desktop, the status bar show the last sync time. Sync runs only when you ask: there is no background sync.

## What you get

```
Sleeper/
  Sleeper.base
  Players/
    Patrick Mahomes.md
  2026/
    My League/
      My League.md
      Transactions.md
      Teams/
        Team Name.md
      Matchups/
        W01.md … W17.md
      Draft.md
```

- **League note**: scoring type, roster slots, your team, and a standings table linking every team.
- **Team note**: manager, record, rank, points for and against, and the starters, bench, reserve and taxi, each linking its player note.
- **Player note**: position, NFL team, injury status, and every team in your tracked leagues that rosters the player. There is one note per player, shared by all your leagues and seasons, and only for players on a tracked roster, never the whole NFL. A dropped player's note is kept, with empty roster lists.
- **Matchup notes**: one per week, with each game, both teams linked, and their points. Teams without a game (a bye, or out of the playoffs) are listed too. The first sync writes every week so far; later syncs refresh only the current and previous weeks, so stat corrections arrive. Delete a week's note and the next sync writes it again.
- **Draft notes**: one per draft once it has started, with every pick by round: team, player, position, keepers, and the price in an auction. Player notes say where they were drafted, and team notes in dynasty leagues list the team's draft picks for the next three seasons, including picks traded in and out. Sleeper has no ADP data, so the notes show only where each player went.
- **Transactions**: one note per league and season listing completed trades, waiver claims, free-agent moves and commissioner moves, newest first. Each entry has its date (US Eastern time, so every device shows the same date) and who got and dropped which players, draft picks and FAAB.

![A team note with its roster, and a player note](docs/team.png)

### Your notes and the plugin's

Each note has a generated region between `<!-- sleeper:generated -->` and `<!-- sleeper:end -->`, and a **My notes** heading below it for you. The plugin owns only that region and the properties in the table below; everything else is yours. Your own properties and tags, text outside the markers, and anything under **My notes** are kept on every sync. If you delete the markers, the plugin still updates its properties but leaves the text alone, and the notice says so.

You can rename and move the notes: the plugin finds them by `sleeper_type` and `sleeper_id`, never by name or folder, and it never renames or moves a note itself. If two notes have the same type and ID, the oldest is used and the notice lists the others, which are left alone. A sync writes a file only when something in it changed.

| Note | Properties the plugin owns |
| --- | --- |
| League | `sleeper_type`, `sleeper_id`, `league_name`, `sleeper_season`, `scoring`, `roster_slots`, `sleeper_teams`, `my_team` |
| Team | `sleeper_type`, `sleeper_id`, `sleeper_league`, `sleeper_season`, `team_name`, `manager`, `wins`, `losses`, `ties`, `points_for`, `points_against`, `sleeper_rank` |
| Player | `sleeper_type`, `sleeper_id`, `sleeper_position`, `nfl_team`, `injury_status`, `rostered_by`, `sleeper_leagues` |
| Matchup | `sleeper_type`, `sleeper_id`, `sleeper_league`, `sleeper_season`, `sleeper_week`, `pairings` |
| Transactions | `sleeper_type`, `sleeper_id`, `sleeper_league`, `sleeper_season`, `sleeper_count` |
| Draft | `sleeper_type`, `sleeper_id`, `sleeper_league`, `sleeper_season`, `draft_type`, `draft_status`, `sleeper_rounds`, `sleeper_count` |

`sleeper_league`, `my_team`, `rostered_by` and `sleeper_leagues` are links (the last two are lists). Names that you might already use for your own properties carry a `sleeper_` prefix. The player's position is `sleeper_position` because Dataview ignores a property named `position`.

### The base

`Sleeper.base` is created in the notes folder on the first sync, with three views:

- **Standings**: every team, grouped by league, in rank order, each linking its team note.
- **Players**: rostered players, grouped by position.
- **Injuries**: rostered players with an injury status, grouped by status.

It filters on `sleeper_type`, not on folders, so moved notes still show. The plugin never changes the base after creating it, so your edits to it are safe. **Recreate base** in the command palette writes a fresh one and keeps yours as `Sleeper (old).base`.

![A week's matchup note, beside the base's Injuries view](docs/injuries.png)

### Dataview examples

With the [Dataview](https://github.com/blacksmithgu/obsidian-dataview) plugin, the properties work in queries too. Under **My notes** in a team note, this lists the team's injured players:

````markdown
```dataview
TABLE sleeper_position AS "Position", nfl_team, injury_status
WHERE sleeper_type = "player" AND injury_status AND contains(rostered_by, this.file.link)
SORT injury_status
```
````

And this ranks every team in your tracked leagues this season by points scored:

````markdown
```dataview
TABLE team_name, sleeper_league AS "League", wins, losses, points_for
WHERE sleeper_type = "team" AND sleeper_season = 2026
SORT points_for DESC
```
````

## Seasons and changes

- **New season.** When Sleeper's new league year starts, each sync looks for your leagues' renewals. A renewed league is synced in place of last season's, into a new season folder, and the notice says so. Last season's notes stay as they are. Until a league is renewed, last season's league stays tracked and its players still count as rostered. Sleeper lists a renewed league only once its draft is done.
- **Leagues added by ID** are synced like any other, even if you aren't in them (then there is no `my_team`). If you aren't in the league, its renewal can't be found automatically: the notice says so, and you add next season's league by ID.
- **Untracking a league** (the × button beside it in settings) keeps its notes; they are no longer updated, and its teams drop out of players' `rostered_by` on the next sync.
- **Changing the username** clears the tracked leagues and opens the picker. Existing notes stay.
- **Changing the notes folder** puts new notes, and a new `Sleeper.base` if that folder has none, in the new folder. Existing notes stay where they are and are still updated.
- **Partial failures.** If a request fails, the notes that need its data are neither created nor changed, the rest of the sync goes on, and the notice lists what failed. Player notes change only when every tracked league's rosters arrived, so nobody is shown as dropped by mistake.

## Network use (disclosure)

- The plugin talks only to Sleeper's public read-only API, `https://api.sleeper.app/v1`, and only when you press **Check**, open the league picker, add a league by ID, or sync.
- A sync reads the current NFL season and week, then each tracked league's settings, managers, rosters, the matchups of the weeks it needs, every week's transactions, its drafts and their picks, and its traded draft picks. In a new league year it also reads your leagues list to find renewals.
- The NFL player list (about 15 MB) is downloaded at most once a day and kept, trimmed to five fields, in `players.json` in the plugin's folder.
- Requests carry your Sleeper username or user ID and league IDs, nothing else. There is no telemetry or analytics, and none of your notes are sent anywhere.
- Fantasy Notes for Sleeper is not made by or affiliated with Sleeper.

## Feedback

Please report problems on the [issue tracker](https://github.com/casazium/fantasy-notes-for-sleeper/issues/new?template=bug_report.yml), with the text of the sync notice if there was one. For ideas, feature requests and questions, use [Discussions](https://github.com/casazium/fantasy-notes-for-sleeper/discussions).

## Development

```
npm ci
npm run build          # type-check and production build to main.js
npm run lint           # eslint with eslint-plugin-obsidianmd; must report no warnings
npm test               # offline unit tests on recorded API responses
npm run test:coverage  # the same with a coverage report
npm run test:zones     # the unit tests once per time zone
npm run test:live      # also checks the real Sleeper API (needs SLEEPER_TEST_USERNAME and SLEEPER_TEST_LEAGUE_ID)
```

Tests need Node 22 or newer. [AGENTS.md](AGENTS.md) has the rules the code keeps and a map of the source; [PROPOSAL.md](PROPOSAL.md) is the specification. Manual checks in Obsidian are in [VERIFY.md](VERIFY.md), and releases follow [RELEASE.md](RELEASE.md).

## License

MIT
