/**
 * Whole syncs against the recorded and built fixtures in a fake vault: the milestone 5 checkpoint
 * (standings linking teams, a player on two leagues, a second sync writing nothing) and the
 * partial-failure rules in "Data each note needs".
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { FakeResponse } from "obsidian";
import { fixture, serve } from "../helpers";
import { FakeVault } from "../fake-vault";
import { SleeperClient } from "../../src/sleeper/client";
import { PlayerCache } from "../../src/sleeper/playerCache";
import { runSync } from "../../src/sync/syncEngine";
import type { Roster } from "../../src/sleeper/types";
import { GEN_END, GEN_START } from "../../src/vault/sections";

const L = "1100000000000000001";
const B = "1200000000000000001";
const U = "1100000000000000101";
const recorded = { id: L, name: "Test Dynasty League", season: "2027" };
const built = { id: B, name: "Built Test League", season: "2026" };
const ok = (json: unknown): FakeResponse => ({ status: 200, json });

function routes(over: Record<string, FakeResponse> = {}): Record<string, FakeResponse> {
  return {
    "/state/nfl": ok(fixture("recorded/state.json")),
    [`/league/${L}`]: ok(fixture("recorded/league.json")),
    [`/league/${L}/users`]: ok(fixture("recorded/users.json")),
    [`/league/${L}/rosters`]: ok(fixture("recorded/rosters.json")),
    [`/league/${B}`]: ok(fixture("built/league.json")),
    [`/league/${B}/users`]: ok(fixture("built/users.json")),
    [`/league/${B}/rosters`]: ok(fixture("built/rosters.json")),
    "/players/nfl": ok(fixture("recorded/players.json")),
    ...over,
  };
}

function setup() {
  const vault = new FakeVault();
  const store = { text: null as string | null };
  const players = new PlayerCache({ read: async () => store.text, write: async (t) => { store.text = t; } });
  const client = new SleeperClient({ retries: 0, sleep: async () => {} });
  const sync = (leagues = [recorded, built], folder = "Sleeper") => runSync({ client, app: vault.app(), players, folder, userId: U, leagues, waitMs: 0 });
  return { vault, sync };
}

const notesOf = (v: FakeVault, type: string) => [...v.files.keys()].filter((p) => p.endsWith(".md") && v.frontmatter(p)?.sleeper_type === type);
const rostered = (rosters: Roster[]) => new Set(rosters.flatMap((r) => [...(r.players ?? []), ...(r.starters ?? []), ...(r.reserve ?? []), ...(r.taxi ?? [])]).filter((id) => id !== "0"));
const allPlayers = rostered([...fixture<Roster[]>("recorded/rosters.json"), ...fixture<Roster[]>("built/rosters.json")]);

describe("a full sync", () => {
  it("writes league, team and player notes and the base", async () => {
    const { vault, sync } = setup();
    serve(routes());
    const r = await sync();
    assert.deepEqual(r.errors, []);
    assert.equal(notesOf(vault, "league").length, 2);
    assert.equal(notesOf(vault, "team").length, 14);
    assert.equal(notesOf(vault, "player").length, allPlayers.size);
    assert.equal(r.created, 2 + 14 + allPlayers.size);
    assert.deepEqual([r.updated, r.unchanged], [0, 0]);
    assert.deepEqual(r.info, ["Created Sleeper/Sleeper.base with the Standings, Players and Injuries views."]);
    assert.ok(vault.files.has("Sleeper/Sleeper.base"));
  });

  it("the league note's standings link every team note, and each team links back and to its players", async () => {
    const { vault, sync } = setup();
    serve(routes());
    await sync();
    const league = vault.text("Sleeper/2026/Built Test League/Built Test League.md");
    const links = [...league.matchAll(/^\| \d+ \| \[\[([^\]\\]+)\\\|/gm)].map((m) => m[1]);
    // "Team 3" is also a team in the other league, so its link is the full path.
    assert.deepEqual(links, ["bravo_mgr", "Gridiron Gang 1", "Sleeper/2026/Built Test League/Teams/Team 3", "delta_mgr"]);
    for (const name of links) assert.ok(vault.files.has(name.includes("/") ? `${name}.md` : `Sleeper/2026/Built Test League/Teams/${name}.md`), name);
    const team = vault.text("Sleeper/2026/Built Test League/Teams/Gridiron Gang 1.md");
    assert.equal(vault.frontmatter("Sleeper/2026/Built Test League/Teams/Gridiron Gang 1.md")?.sleeper_league, "[[Built Test League|Built Test League]]");
    assert.match(team, /- QB: \[\[Patrick Mahomes\|Patrick Mahomes\]\]/);
    // A player the database doesn't know still gets a note, named by ID.
    assert.match(team, /### Reserve\n\n- \[\[Player 1234\|Player 1234\]\]/);
    assert.equal(vault.frontmatter("Sleeper/Players/Player 1234.md")?.position, null);
    // The user's team in the recorded league.
    const rec = vault.frontmatter("Sleeper/2027/Test Dynasty League/Test Dynasty League.md");
    assert.equal(rec?.my_team, "[[test_manager|test_manager]]");
    assert.equal(rec?.sleeper_teams, 10);
    assert.equal(vault.frontmatter("Sleeper/2026/Built Test League/Built Test League.md")?.my_team, null);
  });

  it("a player on teams in two tracked leagues lists both, on the first sync", async () => {
    const { vault, sync } = setup();
    serve(routes());
    await sync();
    const fm = vault.frontmatter("Sleeper/Players/Patrick Mahomes.md");
    assert.equal(fm?.sleeper_id, "4046");
    assert.equal((fm?.rostered_by as string[]).length, 2);
    assert.deepEqual(fm?.sleeper_leagues, ["[[Built Test League|Built Test League]]", "[[Test Dynasty League|Test Dynasty League]]"]);
    assert.match(vault.text("Sleeper/Players/Patrick Mahomes.md"), /Rostered by \[\[Gridiron Gang 1\|Gridiron Gang 1\]\] in \[\[Built Test League\|Built Test League\]\]; \[\[[^\]]+\]\] in \[\[Test Dynasty League\|Test Dynasty League\]\]\./);
  });

  it("a second sync with the same data writes no files", async () => {
    const { vault, sync } = setup();
    serve(routes());
    const first = await sync();
    vault.writes = [];
    const second = await sync();
    assert.deepEqual(vault.writes, []);
    assert.deepEqual([second.created, second.updated, second.unchanged], [0, 0, first.created]);
    assert.deepEqual(second.info, []);
  });

  it("keeps a dropped player's note with empty lists, and never makes a note for a free agent", async () => {
    const { vault, sync } = setup();
    serve(routes());
    await sync();
    vault.edit("Sleeper/Players/Player 4017.md", (t) => t.replace("## My notes\n\n", "## My notes\n\nWatch him.\n"));
    const rosters = fixture<Roster[]>("built/rosters.json");
    rosters[0].players = (rosters[0].players ?? []).filter((id) => id !== "4017");
    serve(routes({ [`/league/${B}/rosters`]: ok(rosters) }));
    vault.writes = [];
    const r = await sync();
    const fm = vault.frontmatter("Sleeper/Players/Player 4017.md");
    assert.deepEqual([fm?.rostered_by, fm?.sleeper_leagues], [[], []]);
    assert.match(vault.text("Sleeper/Players/Player 4017.md"), /Not rostered in a tracked league\.[\s\S]*Watch him\./);
    // The team note and the player note changed, nothing else.
    assert.equal(r.updated, 2);
    assert.ok(!notesOf(vault, "player").some((p) => vault.frontmatter(p)?.sleeper_id === "9999"));
  });

  it("an untracked league's teams drop out of players' lists, and its notes stay", async () => {
    const { vault, sync } = setup();
    serve(routes());
    await sync();
    await sync([recorded]);
    assert.equal((vault.frontmatter("Sleeper/Players/Patrick Mahomes.md")?.rostered_by as string[]).length, 1);
    assert.deepEqual(vault.frontmatter("Sleeper/Players/Player 1234.md")?.rostered_by, []);
    assert.ok(vault.files.has("Sleeper/2026/Built Test League/Built Test League.md"));
  });

  it("if one league's rosters fail, no player note is created or changed, and the error is named", async () => {
    const { vault, sync } = setup();
    serve(routes());
    await sync([recorded]);
    const before = new Map(notesOf(vault, "player").map((p) => [p, vault.text(p)]));
    serve(routes({ [`/league/${B}/rosters`]: { status: 500, json: null } }));
    vault.writes = [];
    const r = await sync();
    assert.equal(r.errors.length, 1);
    assert.match(r.errors[0], /^Built Test League \(2026\): rosters: /);
    assert.deepEqual(r.info, ["Player notes were not updated, because some leagues' data didn't arrive."]);
    assert.deepEqual(new Map(notesOf(vault, "player").map((p) => [p, vault.text(p)])), before);
    assert.ok(!vault.files.has("Sleeper/2026/Built Test League/Built Test League.md"), "the failed league's notes aren't created");
    assert.deepEqual(vault.writes, []);
  });

  it("without the player database, league notes are written but no team or player notes", async () => {
    const { vault, sync } = setup();
    serve(routes({ "/players/nfl": { status: 503, json: null } }));
    const r = await sync();
    assert.match(r.errors[0], /^Player database: /);
    assert.deepEqual(r.info.slice(0, 1), ["Team and player notes were not updated, because the player database didn't arrive."]);
    assert.equal(notesOf(vault, "league").length, 2);
    assert.equal(notesOf(vault, "team").length, 0);
    assert.equal(notesOf(vault, "player").length, 0);
  });

  it("reports notes whose markers were deleted, and duplicates", async () => {
    const { vault, sync } = setup();
    serve(routes());
    await sync();
    const team = "Sleeper/2026/Built Test League/Teams/Team 3.md";
    vault.edit(team, (t) => t.replace(GEN_START, "").replace(GEN_END, ""));
    vault.add("Copy of Team 3.md", vault.text(team), 999_999_999);
    const r = await sync();
    assert.deepEqual(r.missingMarkers, [team]);
    assert.deepEqual(r.duplicates, [`Copy of Team 3.md (the same team as ${team}, which is used)`]);
  });

  it("puts new notes in the notes folder setting and leaves existing ones where they are", async () => {
    const { vault, sync } = setup();
    serve(routes());
    await sync([built]);
    await sync([built, recorded], "Fantasy");
    assert.ok(vault.files.has("Sleeper/2026/Built Test League/Built Test League.md"));
    assert.ok(vault.files.has("Fantasy/2027/Test Dynasty League/Test Dynasty League.md"));
    assert.ok(vault.files.has("Fantasy/Sleeper.base"));
    // Players already noted stay in the old folder; new ones go in the new one.
    assert.ok(vault.files.has("Sleeper/Players/Patrick Mahomes.md"));
    assert.ok(!vault.files.has("Fantasy/Players/Patrick Mahomes.md"));
    assert.ok(notesOf(vault, "player").some((p) => p.startsWith("Fantasy/Players/")));
  });

  it("collects a note that can't be written as an error and goes on", async () => {
    const { vault, sync } = setup();
    serve(routes());
    vault.add("Sleeper", "a file where the folder should be");
    const r = await sync([built]);
    assert.ok(r.errors.length > 0);
    assert.ok(r.errors.every((e) => /^Couldn't (create the|write|create the base)/.test(e)), r.errors.join("\n"));
  });

  it("writes players without a note as plain text in team notes", async () => {
    const { vault, sync } = setup();
    serve(routes({ [`/league/${B}/rosters`]: { status: 500, json: null } }));
    await sync();
    assert.equal(notesOf(vault, "player").length, 0);
    const team = vault.text("Sleeper/2027/Test Dynasty League/Teams/test_manager.md");
    assert.match(team, /### Starters\n\n- QB: [^[\n]+\n/);
    assert.match(team, /\[\[Test Dynasty League\|Test Dynasty League\]\]/);
  });

  it("collects a failed write as an error and goes on with the other notes", async () => {
    const { vault, sync } = setup();
    serve(routes());
    await sync([built]);
    const app = vault.app();
    const broken = { ...app, vault: { ...app.vault, process: () => Promise.reject(new Error("locked")) } };
    const players = new PlayerCache({ read: async () => null, write: async () => {} });
    const changed = fixture<Roster[]>("built/rosters.json").map((r) => ({ ...r, settings: { ...r.settings, wins: 0 } }));
    serve(routes({ [`/league/${B}/rosters`]: ok(changed) }));
    const r = await runSync({ client: new SleeperClient({ retries: 0, sleep: async () => {} }), app: broken as typeof app, players, folder: "Sleeper", userId: U, leagues: [built], waitMs: 0 });
    assert.ok(r.errors.some((e) => /^Couldn't write Sleeper\/2026\/Built Test League\/.*: locked$/.test(e)));
    assert.ok(r.unchanged > 0, "the notes that didn't need writing are still counted");
  });
});
