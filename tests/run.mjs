// Runs the tests with Node's test runner. TypeScript is compiled per file on load (tests/loader.mjs).
//   node tests/run.mjs              unit tests (offline)
//   node tests/run.mjs --coverage   unit tests + coverage report; fails below the thresholds
//   node tests/run.mjs --live       also the live checks against the real Sleeper API (tests/live.test.ts)
//   node tests/run.mjs --zones      unit tests once per time zone in ZONES (transaction dates must not depend on it)
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.dirname(here);
const coverage = process.argv.includes("--coverage");

const files = readdirSync(path.join(here, "unit")).filter((f) => f.endsWith(".test.ts")).sort().map((f) => path.join("tests", "unit", f));
if (process.argv.includes("--live") || process.env.LIVE) files.push(path.join("tests", "live.test.ts"));

// The coverage target is the plugin's logic. The UI (plugin entry, settings tab, league picker) needs a
// real Obsidian window, so it's checked by hand in a test vault (VERIFY.md) and left out of the numbers.
const UI = ["src/main.ts", "src/settings.ts", "src/leaguePicker.ts"];
const args = ["--import", "./tests/register.mjs", "--enable-source-maps", "--test"];
if (coverage) {
  args.push(
    "--experimental-test-coverage",
    "--test-coverage-include=src/**",
    ...UI.map((f) => `--test-coverage-exclude=${f}`),
    // Branches and functions are the real bar. Line % depends on the Node version: Node 22 counts
    // type-only lines (interfaces, `import type`, their comments) as uncovered, Node 26 doesn't, so
    // the same tests read ~94% on one and ~99% on the other. The line floor only catches big drops.
    "--test-coverage-lines=90",
    "--test-coverage-branches=98",
    "--test-coverage-functions=100",
  );
}
// Behind New York (DST), UTC, ahead of it by a whole day, and a half-hour offset.
const ZONES = ["America/Los_Angeles", "UTC", "Pacific/Auckland", "Asia/Kolkata"];
if (process.argv.includes("--zones")) {
  for (const tz of ZONES) {
    console.log(`\n# TZ=${tz}`);
    const r = spawnSync(process.execPath, [...args, "--test-reporter=dot", ...files], { stdio: "inherit", cwd: root, env: { ...process.env, TZ: tz } });
    if (r.status !== 0) { console.error(`Failed under TZ=${tz}`); process.exit(r.status ?? 1); }
  }
  process.exit(0);
}
const r = spawnSync(process.execPath, [...args, ...files], { stdio: "inherit", cwd: root });
process.exit(r.status ?? 1);
