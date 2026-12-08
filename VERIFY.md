# Manual checks in Obsidian

The automated tests cover the API client, the derivation rules, the note writer and the renderers. They can't cover Obsidian's UI, Bases or a real sync. Run these checks in `test-vault/` with Obsidian 1.10.3 or newer: `npm run build`, then copy `main.js`, `manifest.json` and `styles.css` into `test-vault/.obsidian/plugins/fantasy-notes-for-sleeper/`.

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
