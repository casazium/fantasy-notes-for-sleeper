# Manual checks in Obsidian

The automated tests cover the API client, the derivation rules, the note writer and the renderers. They can't cover Obsidian's UI, Bases or a real sync. Run these checks in `test-vault/` with Obsidian 1.10.3 or newer: `npm run build`, then copy `main.js`, `manifest.json` and `styles.css` into `test-vault/.obsidian/plugins/fantasy-notes-for-sleeper/`. Quit and reopen Obsidian after copying a new build: *View → Force Reload* keeps running the old plugin code.

## Milestone 1: scaffold
- [x] The plugin appears in Settings → Community plugins as **Fantasy Notes for Sleeper** and turns on without errors in the developer console.
- [x] Its settings tab opens and is empty (milestone 1 only; milestone 3 filled it).

## Milestone 3: settings, league picker and sync shell
- [x] With no username checked, **Sync now** (command or ribbon icon) shows a notice and opens the plugin's settings.
- [x] Typing in the username field makes no request (developer console, Network tab); an unknown name shows "There is no Sleeper user named …" after **Check**.
- [x] **Check** with a real username shows "Checked: …" and opens the league picker with the season before `league_season`, that season and the next.
- [x] In the picker, "Add league by ID or link" rejects an invite link (`sleeper.com/i/…`) and an unknown ID with a clear message, and finds `SLEEPER_TEST_LEAGUE_ID` by ID, by `https://sleeper.com/leagues/<id>/…` and by `https://sleeper.com/beta/leagues/<id>/…`, showing its name and season before **Add**.
- [x] Closing the picker shows the tracked leagues in settings; the trash button (or Delete on 1.13+) untracks one; they persist after restarting Obsidian.
- [x] With a username but no leagues, **Sync now** opens the picker.
- [x] **Sync now** shows "Sleeper sync: 0 created, 0 updated, 0 unchanged, 0 errors, 0 duplicates." and updates the last sync time in settings and in the status bar (desktop).
- [x] With the network off, **Sync now** shows the errors in a notice that stays until dismissed.
- [ ] Checking a different username clears the tracked leagues and opens the picker.
- [x] On Obsidian 1.10.3 to 1.12, the same settings are drawn by `display()` and redraw after Check and the picker.

Done on 2026-12-08 in Obsidian 1.15.1 (macOS): the first-run notice, an unknown username, Check, the picker (the test league listed under 2027), an invite link rejected, the test league found by its address and added, the settings redraw, and Sync now with zero counts and the last sync time. Not yet done: mobile, Obsidian before 1.13, the network-off case, and a second Sync now while one runs (the first finished too fast; the lock is unit-tested).

## Milestone 5: leagues, teams, players and the base
- [x] **Sync now** with a tracked league creates `<folder>/<season>/<league>/<league>.md`, a note per team in `Teams/`, a note per rostered player in `<folder>/Players/`, and `<folder>/Sleeper.base`; the notice counts them as created.
- [x] The league note's standings table links every team note, in rank order; each team note links its league and every rostered player.
- [x] `Sleeper.base` opens with the Standings (grouped by league, by rank), Players (grouped by position) and Injuries (grouped by status) views.
- [x] A second **Sync now** reports every note unchanged and changes no file (compare modification times).
- [x] A property, a tag and text under **My notes** added to a team or player note are still there after a sync.
- [ ] With two tracked leagues sharing a player, the player's note lists both teams and both leagues.
- [x] `players.json` is in the plugin's folder and `data.json` stays small; a sync within 24 hours of the last makes no request to `/players/nfl` (Network tab).
- [x] **Recreate base** keeps the old base as `Sleeper (old).base` and opens a fresh one.

Done on 2026-12-08 in Obsidian 1.15.1 (macOS) with the test league: the first sync created 1 league, 10 team and 230 player notes and the base (about 20 seconds); the standings link every team; all three base views show the notes (Injuries: 66 players, matching the notes with an injury status); a second sync reported 241 unchanged and changed no file. `players.json` is 885 KB, `data.json` 236 bytes. Obsidian's frontmatter writer drops the quotes around team IDs such as `…:1`; YAML still reads them as text. Not yet done: two leagues sharing a player (no second real league; covered by unit tests), **Recreate base** in Obsidian, mobile.

## Milestone 6: matchups and transactions
- [ ] **Sync now** with a league in season creates `<league>/Matchups/W01.md` to the current week, each with a table of pairings that links both teams and shows their points, and "No game" for byes; and `<league>/Transactions.md` listing completed transactions newest first, with dates, teams, players, picks and FAAB.
- [ ] A second **Sync now** fetches only the current and previous weeks' matchups (Network tab) and changes no file.
- [ ] A deleted week's note is created again by the next sync; text under **My notes** in a matchup note is kept.
- [x] A league that hasn't started gets a `Transactions.md` saying there are none yet, and no matchup notes, without errors.
- [ ] A league whose season is over gets every week up to its last week.
- [ ] In a vault synced in two time zones, transaction dates are the same.

## Milestone 7: lifecycle and polish
- [x] Clean install on desktop: install from a release build into an empty vault, Check the username, pick a league, Sync now; the notes, the base and the notice appear as the README describes.
- [x] The same on Android and on iPhone: settings, picker, Sync now (the first sync downloads the player list), the last sync time in settings, the notes and the base.
- [ ] Untracking a league keeps its notes; on the next sync its teams leave players' `rostered_by`.
- [ ] Changing the username clears the leagues and opens the picker; changing the folder puts new notes there and keeps updating the old ones.
- [ ] After `league_season` moves on (February), a renewed league is synced into the new season folder and the notice says so; settings show the new season's league; last season's notes are unchanged.
- [ ] A league added by ID that you aren't in is named in the notice after `league_season` moves on.
- [x] The README's Dataview examples work in a vault with Dataview.

Screenshots for the README (`docs/`) and the listing were taken on 2026-12-08 in Obsidian 1.15.1 (macOS) from the made-up league that `tests/demo-vault.ts` writes, put in place of `test-vault/Sleeper/` for the shots. Clean install on desktop done on 2026-12-08 in Obsidian 1.15.1 (macOS), into a new iCloud vault with the build copied in: the plugin asked to be trusted, Sync now without a username opened settings with the notice, Check opened the picker, the first sync created every note and the base with no errors, a second Sync now during the sync said a sync was already running, and the next sync left every file unchanged (no modification times moved).

iPhone, partly done the same day (Obsidian 1.15.1, iOS) on that vault after iCloud brought it over: the plugin enabled after the trust prompt, "Sync Sleeper leagues" ran from the mobile menu and found every note unchanged, the base's Standings view, the league note and its links opened, and the settings tab (also found through Obsidian's settings search) showed the username, the league and the last sync time. Not checked on iPhone: the picker and a first sync into an empty vault, which Android covered.

Android done the same day (Obsidian 1.15.1, Android emulator) in an empty vault with only the build: trust prompt, Sync now without a username (notice, settings opened), Check opened the picker, the first sync downloaded the player list (`players.json`, 0.9 MB) and created every note and the base, the next sync left every file unchanged, and the Standings and Players views, a player note's links and the last sync time in settings all worked. The check message there read "Checked: name (name)" when the display name is the username; it now leaves the display name out in that case.

Dataview 0.5.70, desktop, the same day: both README queries run. The first showed an empty position column, because Dataview deletes any frontmatter property named `position`; the property is now `sleeper_position` (PROPOSAL.md v4.4), and after a sync the query lists the team's injured players with their positions. The second query was run with `sleeper_season = 2027`, the test league's season.

Lifecycle on desktop, the same day: with the notes folder changed, a deleted player note was created again in the new folder (with a new `Sleeper.base` there), and a note in the old folder was still updated. Untracking the only league kept all its notes, and Sync now then opened the picker. Not checked: `rostered_by` losing an untracked league's teams (needs two tracked leagues; covered by unit tests), and changing the username (needs a second Sleeper account).

Still to do: rollover (needs a renewed league), the username change, and untracking one of two leagues.

## Checklist housekeeping

On 2026-12-08 the milestone 1, 3, 5 and 6 boxes above were ticked from the evidence recorded in this file: the clean installs and lifecycle checks in milestone 7, the checklist audit below, the Obsidian 1.12 check and the 0.2.0 mobile checks. In particular:

- **Typing makes no request:** checked in the code and by unit tests, not in the Network tab.
- **Add league by ID or link:** each case was tried on Android for 0.2.0.
- **The player list within 24 hours:** shown by `players.json` keeping its modification time across syncs, not in the Network tab.

Still open, and why:

- **Need a second Sleeper account:** a username change.
- **Need two tracked leagues:** two leagues sharing a player, and untracked teams leaving `rostered_by`. Both are unit-tested.
- **Need a league in season:** every matchup and transaction check in milestone 6 except the not-started league, and "Heroes' pick" in a real transaction. Unit tests cover them with recorded fixtures.
- **Need February 2027:** the rollover checks in milestone 7.
- **Need devices in two time zones:** transaction dates; `npm run test:zones` covers this.

## 0.1.0 release test pass

Run on 2026-12-08 for 0.1.0 (RELEASE.md's "Full test pass"). The code is milestone 7's, which `main` has, plus the version bump.

1. **Automated:** `npm run lint` (no warnings), `npm run build`, `npm run test:coverage` (199 pass; lines 95.7, branches 98.5, functions 100) and `npm run test:zones` pass.
2. **Live API:** `npm run test:live` passes (208).
3. **Desktop:** milestone 7's clean install, Dataview, folder and untrack checks above, synced against the test league in Obsidian 1.15.1; a second sync wrote no files.
4. **Android emulator and iPhone:** milestone 7's checks above, including the player download, a second sync writing nothing, and the last sync time in settings.
5. **Release notes:** `CHANGELOG.md` has a 0.1.0 section.

Not covered: a real rollover (needs a renewed league, February 2027 at the earliest), a username change (needs a second Sleeper account), and untracking one of two leagues (covered by unit tests).

## Checklist audit

PROPOSAL.md's "Testing and release checklist", item by item, on 2026-12-08 (Obsidian 1.15.1). "Unit" names a test in `tests/unit/`; "Manual" is a check in this file.

| Checklist item | Evidence |
| --- | --- |
| Unit tests cover the client, seasons, derivations, region and property merge, renderers, links, file names | Unit: `client`, `seasons`, `derive` (ties, zero games), `sections`, `render`, "cleans display names in links" (`\|`, `]`, `#`), `paths` (`/`, `:`, apostrophes, empty names), "gives namesakes separate notes" |
| A second sync writes no files | Unit: "a second sync with the same data writes no files". Manual: desktop, iPhone and Android, no modification time moved |
| A user's property and tag survive, including `league` and `season` | Unit: "keeps the user's properties, tags and text outside the markers" (adds `league` and `season`). Manual: below |
| Renaming or moving a note makes no duplicate and links still work | Unit: "finds a moved or renamed note by its ID…". Manual: below |
| Duplicates are reported and only the oldest is written | Unit: "reports duplicates and writes only the oldest" |
| A team renamed in Sleeper keeps its file and updates `team_name` | Unit: "never renames a note: a renamed team keeps its file". Not done by hand: it would mean renaming a team in a real league |
| A player in two tracked leagues has one note listing both | Unit: "a player on teams in two tracked leagues lists both, on the first sync" |
| A dropped player keeps their note with empty lists; no free-agent notes | Unit: "keeps a dropped player's note with empty lists…" |
| One league's rosters failing changes no player note | Unit: "if one league's rosters fail…". Manual: network off, below |
| Namesake leagues and teams get separate notes and clear links | Unit: "gives namesakes separate notes and unambiguous links", "puts a second league of the same name and season in its own folder" |
| A stat correction is picked up | Unit: "a re-sync fetches only the current and previous weeks, and picks up a stat correction" |
| The current week's note exists before its games | Unit: "weeks to sync". Live: `state.week` moves early in the week (AGENTS.md, milestone 6) |
| Between seasons, players stay rostered and the picker lists last season | Unit: "keeps an unrenewed league tracked…", "loadPickerSeasons". **Open:** needs a real offseason |
| A renewed league is followed, old notes unchanged | Unit: "follows a renewed league into the new season…". **Open:** needs a renewed league |
| A league with no matchups syncs without errors | Manual: the test league (drafted, not started) synced with 0 errors on desktop, iPhone and Android |
| A failed request changes nothing it fed, with one error notice | Unit: "a failed week loses only that week's note…", "keeps going when one league's request fails". Manual: network off, below |
| Transaction dates match across time zones | Unit: "dates them in US Eastern time whatever the device's zone", run under several zones by `npm run test:zones` |
| A second Sync now during a sync is refused | Unit: `SyncLock`. Manual: desktop, milestone 7 |
| Typing a username makes no request | Code: the field's `onChange` only stores the text; `checkUsername` runs only from **Check**. Unit: "makes no request for an empty name" |
| A league added by ID or address syncs; an invite link is rejected | Unit: `lookupLeague`, "league ID from pasted text". Manual: milestone 3 |
| An unrenewable league added by ID is named in the notice | Unit: "names a league added by ID whose next season can't be found" |
| The base is never changed by a sync; Recreate keeps a copy | Unit: "is created when missing… and never changed after", "Recreate keeps the old base as (old)…". Manual: below |
| `data.json` stays small; the player cache is its own file | Manual: `data.json` 236 bytes, `players.json` 885 KB (milestone 5) |
| Works on mobile; last sync time in settings | Manual: iPhone and Android, milestone 7 |
| A 5,000-note vault doesn't slow startup | Code: `onload` reads `data.json` and registers the settings tab, ribbon icon, commands and status bar; it reads no notes and makes no request |
| Lint reports no warnings | `npm run lint`, 0.1.0 release pass |
| README covers install, setup, formats, owned properties, the base, two Dataview queries | README.md; Dataview checked in milestone 7 |

Manual checks done for this audit (desktop vault synced against the test league, and the Android emulator):

- **Rename, move and user data:** a team note was given `league` and `season` properties, a tag, text under **My notes** and a wrong `sleeper_rank`, then moved and renamed to `Rivals/Rival team.md` outside Obsidian. The next sync made no new team note, fixed the rank, kept the user's properties, tag and text, and pointed the league note's and 23 player notes' links at the new name. Moving it back relinked them again.
- **Recreate base:** with an edited base, the command kept it as `Sleeper (old).base` and wrote a fresh `Sleeper.base` matching the plugin's own; a later sync changed no file, including a second edit to the base.
- **Network off (Android):** with Wi-Fi and mobile data off, Sync now showed one notice that stayed until dismissed, listing four errors and saying player notes were not updated; no file changed.

## 0.1.1 polish

- [x] The base's Standings view shows each team's name as a link that opens its team note.
- [x] With the username checked and no leagues, settings says "No leagues yet. Choose the leagues to sync."
- [ ] A transaction with a draft pick of a team whose name ends in s reads "… Heroes' pick" (unit-tested; the test league has no transactions yet).

Done on 2026-12-08 in Obsidian 1.15.1 (macOS) with a fresh base and this build. `link(file.path, team_name)` was checked only on 1.15.1; `file.asLink(team_name)` showed an empty column there, so the base uses `link()`.

## 0.1.1 release test pass

Run on 2026-12-08 for 0.1.1 (RELEASE.md's "Full test pass"): `main` at the merge of the 0.1.1 fixes, plus the version bump.

1. **Automated:** `npm run lint` (no warnings), `npm run build`, `npm run test:coverage` (199 pass; lines 95.6, branches 98.5, functions 100) and `npm run test:zones` pass.
2. **Live API:** `npm run test:live` passes (208).
3. **Desktop:** the "0.1.1 polish" checks above with this build, and a sync against the test league that changed no file.
4. **Android emulator and iPhone:** not rerun. The changes since 0.1.0 are a base formula, a settings hint and transaction text; mobile was checked for 0.1.0.
5. **Release notes:** `CHANGELOG.md` has a 0.1.1 section.

## Milestone D2: draft notes (0.2)

Desktop test vault, Obsidian 1.15.1, on 2026-12-08, with this branch's build (quit and reopened Obsidian after copying it):

- **First sync after the update:** 1 created (the test league's `Draft.md`), 230 updated (every drafted player note gains its draft line), 12 unchanged, no errors. The note shows "Snake draft, 10 teams, 23 rounds. Complete." and 23 round tables with team and player links; `sleeper_count` is 230.
- **Player notes:** the first pick's note reads "Drafted 1.01 (1 overall) by Team 2 in <league> 2027 Draft", linking the team and the draft note.
- **Second sync:** 0 created, 0 updated, 243 unchanged.
- Not checked live: a draft in progress, an auction, keepers, a league with two drafts. Unit tests cover them with `built/` fixtures.

## Milestone D3: future picks and transaction links (0.2)

Desktop test vault, Obsidian 1.15.1, on 2026-12-08, after copying this branch's build and reopening Obsidian:

- **First sync:** 0 created, 10 updated (every team note gains its Draft picks section), 233 unchanged, no errors. The test league is dynasty with 3 future rounds and its 2027 draft is done, so each team lists `2028`, `2029` and `2030`: round 1, round 2, round 3. It has no traded picks, so no team shows another team's pick or "Traded away".
- **Second sync:** 0 created, 0 updated, 243 unchanged.
- Not checked live: traded future picks and a traded pick in the transaction log (the test league has no trades). Unit tests cover them with `built/traded-picks.json` and `built/transactions-3.json`.

## 0.2.0 release test pass

Run on 2026-12-08 for 0.2.0 (RELEASE.md's "Full test pass"): `main` at the merge of milestone D3, plus the version bump.

1. **Automated:** `npm run lint` (no warnings), `npm run build`, `npm run test:coverage` (235 pass; lines 96.2, branches 98.3, functions 100) and `npm run test:zones` pass.
2. **Live API:** `npm run test:live` passes (245).
3. **Desktop:** the "Milestone D2" and "Milestone D3" checks above, whose builds match this commit's source (`main` has the same tree as the D3 branch). Each ended with a second sync that wrote no file.
4. **Android emulator and iPhone:** done after the release; see "0.2.0 on mobile" below.
5. **Release notes:** `CHANGELOG.md` has a 0.2.0 section.

## Obsidian 1.12

Done on 2026-12-08 with Obsidian 1.12.7 (macOS, from Obsidian's GitHub releases), started with its own settings folder so it loaded its own app package and not a newer one, and the 0.2.0 build in an empty vault:

- After the trust prompt the plugin loaded, with its ribbon icon and status bar.
- The settings tab was drawn by `display()`: the intro, username with Check, the tracked league, Choose leagues, notes folder and last sync.
- The trash button untracked the league and the tab redrew with "No leagues yet". Check then opened the picker (2027, 2026 and 2025 seasons, and "Add league by ID or link"). Choosing the league and Done redrew the tab with it.
- **Sync now:** 243 created, 0 errors, and `Sleeper.base`; the second sync reported 243 unchanged and no file's modification time moved. The base's Standings view opened, grouped by league. The last sync time showed in settings and the status bar.

## 0.2.0 on mobile

Done on 2026-12-08 with Obsidian 1.15.1 and the 0.2.0 build.

- **Android emulator:** run in the vault last synced by 0.1.
  - The first sync reported 1 created (`Draft.md`), 240 updated (230 player notes gained their draft line, and 10 team notes their Draft picks section), 2 unchanged and no errors. The second sync reported 243 unchanged and no file's modification time moved.
  - The draft note's round tables fit the phone's width. A team note showed 2028 to 2030, rounds 1 to 3.
  - The player list was not downloaded again within 24 hours.
  - In the picker, "Add league by ID or link":
    - rejected an invite link;
    - said no league has an unknown ID;
    - found the test league by its ID, by its `sleeper.com/leagues/…` address and by its `sleeper.com/beta/leagues/…` address, marking it "Already tracked".
- **iPhone (iPhone Mirroring):** run in the iCloud vault after restarting Obsidian with the 0.2.0 plugin files.
  - Sync Sleeper leagues from the mobile menu updated 132 player notes whose Sleeper data had changed since the desktop sync that morning; their text matched the Android notes. There were no errors.
  - The next sync reported 0 created, 0 updated and 243 unchanged.
  - The draft note opened with its properties and round tables.
