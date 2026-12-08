# Manual checks in Obsidian

The automated tests cover the API client, the derivation rules, the note writer and the renderers. They can't cover Obsidian's UI, Bases or a real sync. Run these checks in `test-vault/` with Obsidian 1.10.3 or newer: `npm run build`, then copy `main.js`, `manifest.json` and `styles.css` into `test-vault/.obsidian/plugins/fantasy-notes-for-sleeper/`. Quit and reopen Obsidian after copying a new build: *View → Force Reload* keeps running the old plugin code.

## Milestone 1: scaffold
- [ ] The plugin appears in Settings → Community plugins as **Fantasy Notes for Sleeper** and turns on without errors in the developer console.
- [ ] Its settings tab opens and is empty.

## Milestone 3: settings, league picker and sync shell
- [ ] With no username checked, **Sync now** (command or ribbon icon) shows a notice and opens the plugin's settings.
- [ ] Typing in the username field makes no request (developer console, Network tab); an unknown name shows "There is no Sleeper user named …" after **Check**.
- [ ] **Check** with a real username shows "Checked: …" and opens the league picker with the season before `league_season`, that season and the next.
- [ ] In the picker, "Add league by ID or link" rejects an invite link (`sleeper.com/i/…`) and an unknown ID with a clear message, and finds `SLEEPER_TEST_LEAGUE_ID` by ID, by `https://sleeper.com/leagues/<id>/…` and by `https://sleeper.com/beta/leagues/<id>/…`, showing its name and season before **Add**.
- [ ] Closing the picker shows the tracked leagues in settings; the trash button (or Delete on 1.13+) untracks one; they persist after restarting Obsidian.
- [ ] With a username but no leagues, **Sync now** opens the picker.
- [ ] **Sync now** shows "Sleeper sync: 0 created, 0 updated, 0 unchanged, 0 errors, 0 duplicates." and updates the last sync time in settings and in the status bar (desktop).
- [ ] With the network off, **Sync now** shows the errors in a notice that stays until dismissed.
- [ ] Checking a different username clears the tracked leagues and opens the picker.
- [ ] On Obsidian 1.10.3 to 1.12, the same settings are drawn by `display()` and redraw after Check and the picker.

Done on 2026-12-08 in Obsidian 1.15.1 (macOS): the first-run notice, an unknown username, Check, the picker (the test league listed under 2027), an invite link rejected, the test league found by its address and added, the settings redraw, and Sync now with zero counts and the last sync time. Not yet done: mobile, Obsidian before 1.13, the network-off case, and a second Sync now while one runs (the first finished too fast; the lock is unit-tested).

## Milestone 5: leagues, teams, players and the base
- [ ] **Sync now** with a tracked league creates `<folder>/<season>/<league>/<league>.md`, a note per team in `Teams/`, a note per rostered player in `<folder>/Players/`, and `<folder>/Sleeper.base`; the notice counts them as created.
- [ ] The league note's standings table links every team note, in rank order; each team note links its league and every rostered player.
- [ ] `Sleeper.base` opens with the Standings (grouped by league, by rank), Players (grouped by position) and Injuries (grouped by status) views.
- [ ] A second **Sync now** reports every note unchanged and changes no file (compare modification times).
- [ ] A property, a tag and text under **My notes** added to a team or player note are still there after a sync.
- [ ] With two tracked leagues sharing a player, the player's note lists both teams and both leagues.
- [ ] `players.json` is in the plugin's folder and `data.json` stays small; a sync within 24 hours of the last makes no request to `/players/nfl` (Network tab).
- [ ] **Recreate base** keeps the old base as `Sleeper (old).base` and opens a fresh one.

Done on 2026-12-08 in Obsidian 1.15.1 (macOS) with the test league: the first sync created 1 league, 10 team and 230 player notes and the base (about 20 seconds); the standings link every team; all three base views show the notes (Injuries: 66 players, matching the notes with an injury status); a second sync reported 241 unchanged and changed no file. `players.json` is 885 KB, `data.json` 236 bytes. Obsidian's frontmatter writer drops the quotes around team IDs such as `…:1`; YAML still reads them as text. Not yet done: two leagues sharing a player (no second real league; covered by unit tests), **Recreate base** in Obsidian, mobile.

## Milestone 6: matchups and transactions
- [ ] **Sync now** with a league in season creates `<league>/Matchups/W01.md` to the current week, each with a table of pairings that links both teams and shows their points, and "No game" for byes; and `<league>/Transactions.md` listing completed transactions newest first, with dates, teams, players, picks and FAAB.
- [ ] A second **Sync now** fetches only the current and previous weeks' matchups (Network tab) and changes no file.
- [ ] A deleted week's note is created again by the next sync; text under **My notes** in a matchup note is kept.
- [ ] A league that hasn't started gets a `Transactions.md` saying there are none yet, and no matchup notes, without errors.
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

## 0.1.0 release test pass

Run on 2026-12-08 for 0.1.0 (RELEASE.md's "Full test pass"). The code is milestone 7's, which `main` has, plus the version bump.

1. **Automated:** `npm run lint` (no warnings), `npm run build`, `npm run test:coverage` (199 pass; lines 95.7, branches 98.5, functions 100) and `npm run test:zones` pass.
2. **Live API:** `npm run test:live` passes (208).
3. **Desktop:** milestone 7's clean install, Dataview, folder and untrack checks above, synced against the test league in Obsidian 1.15.1; a second sync wrote no files.
4. **Android emulator and iPhone:** milestone 7's checks above, including the player download, a second sync writing nothing, and the last sync time in settings.
5. **Release notes:** `CHANGELOG.md` has a 0.1.0 section.

Not covered: a real rollover (needs a renewed league, February 2027 at the earliest), a username change (needs a second Sleeper account), and untracking one of two leagues (covered by unit tests).
