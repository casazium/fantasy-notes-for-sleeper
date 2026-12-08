# Manual checks in Obsidian

The automated tests cover the API client, the derivation rules, the note writer and the renderers. They can't cover Obsidian's UI, Bases or a real sync. Run these checks in `test-vault/` with Obsidian 1.10.3 or newer: `npm run build`, then copy `main.js`, `manifest.json` and `styles.css` into `test-vault/.obsidian/plugins/fantasy-notes-for-sleeper/`.

## Milestone 1: scaffold
- [ ] The plugin appears in Settings → Community plugins as **Fantasy Notes for Sleeper** and turns on without errors in the developer console.
- [ ] Its settings tab opens and is empty.
