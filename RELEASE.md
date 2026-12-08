# Releasing Fantasy Notes for Sleeper

Every published release goes to the Obsidian community directory, which reviews it and offers it to users as an update. So release in **tested batches**, not after every change.

## When to release

- **Merge often, release rarely.** Every change goes through a feature branch and a pull request, and is merged to `main` once CI passes. Merging doesn't release anything. Changes collect on `main` until a batch is ready.
- **Release a batch** when its features are finished and the full test pass below has run on what's on `main`.
- **Release at once** only for:
  - a bug that can damage notes: overwriting the user's own properties or text, or writing to the wrong note;
  - a Sleeper API change that breaks sync;
  - an error from the directory's review that stops the plugin being installed.

  Even then, run the parts of the test pass that the fix touches.
- **Bump the version only when releasing.** The directory reads `manifest.json` on `main`, so the version there must always be a published release.

## Full test pass

Run all of this on the commit you'll tag, and note the results in [VERIFY.md](VERIFY.md):

1. **Automated:** `npm run lint`, `npm run build`, `npm run test:coverage` and `npm run test:zones` pass. Lint must report no warnings: it uses the same `eslint-plugin-obsidianmd` rules as the directory's review.
2. **Live API:** `npm run test:live` passes with `SLEEPER_TEST_USERNAME` and `SLEEPER_TEST_LEAGUE_ID` set. A failure here means Sleeper changed something: fix it, or record it, before releasing.
3. **Desktop:** the VERIFY.md sections for everything in the batch, in `test-vault/`, synced against a real league. Then sync twice and check that the second sync writes no files (`git status test-vault/` if the vault is under git).
4. **Android emulator and iPhone:** for anything you can see or touch, and for sync itself (the player file is about 15 MB). Check that the last sync time shows in settings.
5. **Release notes:** list what changed for users since the last release, from the merged pull requests, under the version's heading in `CHANGELOG.md`.

## Cutting a release

Versions are plain `x.y.z` (Obsidian supports nothing else), and the git tag must equal the version exactly, with no `v` prefix. `.npmrc` sets `tag-version-prefix=""`.

1. On a branch, run `npm version x.y.z --no-git-tag-version`. This bumps `package.json` and `manifest.json`, and records `minAppVersion` for the new version in `versions.json`. Open a pull request and merge it once CI passes.
2. On `main`, tag and push: `git tag x.y.z && git push origin x.y.z`.
3. The **Release** workflow then:
   1. builds, lints and runs the tests;
   2. fails if the tag doesn't match `manifest.json`;
   3. attests build provenance for `main.js` and `styles.css`;
   4. creates the GitHub release with `main.js`, `manifest.json` and `styles.css`, with the version's section of `CHANGELOG.md` as notes (GitHub's generated notes if it has none).
4. Check the release's assets.
5. In the directory (community.obsidian.md), use **Check for new releases** on the plugin's page, and check its automated review.

If `minAppVersion` changes, edit it in `manifest.json` **before** running `npm version`, so `versions.json` records the right minimum for the new version.

## Community directory (0.1.0 submission, milestone 8)

Obsidian takes submissions through the community directory at **community.obsidian.md**. The directory reads `manifest.json` at the head of the default branch, installs from the GitHub release whose tag matches its version, and reviews each release automatically. Fix any errors it reports with a new, higher version.

Before submitting:

- Re-read Sleeper's API terms: the plugin uses the Sleeper name descriptively only and stays free, since the API is free for non-commercial use.
- `README.md` covers install, setup, note formats, which properties the plugin owns, the base, and two Dataview example queries, with screenshots.
- `manifest.json`: id `fantasy-notes-for-sleeper` (lowercase, no "obsidian", doesn't end in "plugin"), name in Basic Latin without "Obsidian" or "Plugin", author Casazium, `authorUrl` the GitHub organization, `minAppVersion` 1.10.3, `isDesktopOnly` false.
- The listing images go in `listing/` (git-ignored, uploaded by hand on the plugin's page).
