/**
 * Whole syncs against the recorded and built fixtures in a fake vault: the milestone 5 checkpoint
 * (standings linking teams, a player on two leagues, a second sync writing nothing) and the
 * partial-failure rules in "Data each note needs".
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { __requests, type FakeResponse } from "obsidian";
import { fixture, serve } from "../helpers";
import { FakeVault } from "../fake-vault";
import { SleeperClient } from "../../src/sleeper/client";
import { PlayerCache } from "../../src/sleeper/playerCache";
import { runSync } from "../../src/sync/syncEngine";
import type { NflState, Roster } from "../../src/sleeper/types";
import { GEN_END, GEN_START } from "../../src/vault/sections";

const L = "1100000000000000001";
const B = "1200000000000000001";
const U = "1100000000000000101";
const LD = "1100000000000000201"; // the recorded league's draft
const BD = "1200000000000000201"; // the built league's auction, in progress
const recorded = { id: L, name: "Test Dynasty League", season: "2027" };
const built = { id: B, name: "Built Test League", season: "2026" };
const ok = (json: unknown): FakeResponse => ({ status: 200, json });

/** The built league plays weeks 1 to 13 (week 13 from its fixture, the others a plain schedule); only week 3 has transactions. */
function gameRoutes(): Record<string, FakeResponse> {
  const r: Record<string, FakeResponse> = { [`/league/${L}/transactions/1`]: ok([]) };
  for (let w = 1; w <= 18; w++) {
    r[`/league/${B}/matchups/${w}`] = ok(w === 13 ? fixture("built/matchups-13.json") : weekly(w));
    r[`/league/${B}/transactions/${w}`] = ok(w === 3 ? fixture("built/transactions-3.json") : []);
  }
  return r;
}
const weekly = (w: number) => [1, 2, 3, 4].map((roster_id) => ({ roster_id, matchup_id: roster_id <= 2 ? 1 : 2, points: 100 + w + roster_id / 10 }));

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
    [`/league/${L}/drafts`]: ok(fixture("recorded/drafts.json")),
    [`/draft/${LD}/picks`]: ok(fixture("recorded/picks.json")),
    [`/league/${B}/drafts`]: ok(fixture("built/drafts.json")),
    [`/league/${L}/traded_picks`]: ok(fixture("recorded/traded-picks.json")),
    [`/league/${B}/traded_picks`]: ok(fixture("built/traded-picks.json")),
    [`/draft/${BD}/picks`]: ok(fixture("built/picks.json")),
    ...gameRoutes(),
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
  it("writes league, team, player, matchup and transaction notes and the base", async () => {
    const { vault, sync } = setup();
    serve(routes());
    const r = await sync();
    assert.deepEqual(r.errors, []);
    assert.equal(notesOf(vault, "league").length, 2);
    assert.equal(notesOf(vault, "team").length, 14);
    assert.equal(notesOf(vault, "player").length, allPlayers.size);
    // The built league is in week 13 of 2026; the recorded 2027 league hasn't started, so it has no weeks.
    assert.deepEqual(notesOf(vault, "matchup").map((p) => p.slice(p.lastIndexOf("/") + 1)), Array.from({ length: 13 }, (_, i) => `W${String(i + 1).padStart(2, "0")}.md`));
    assert.ok(notesOf(vault, "matchup").every((p) => p.startsWith("Sleeper/2026/Built Test League/Matchups/")));
    assert.deepEqual(notesOf(vault, "transactions").sort(), ["Sleeper/2026/Built Test League/Transactions.md", "Sleeper/2027/Test Dynasty League/Transactions.md"]);
    assert.deepEqual(notesOf(vault, "draft").sort(), ["Sleeper/2026/Built Test League/Draft.md", "Sleeper/2027/Test Dynasty League/Draft.md"]);
    assert.equal(r.created, 2 + 14 + allPlayers.size + 13 + 2 + 2);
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
    assert.equal(vault.frontmatter("Sleeper/Players/Player 1234.md")?.sleeper_position, null);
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
    // Matchups before the previous week (11 of them) are not fetched again, so they aren't counted.
    assert.deepEqual([second.created, second.updated, second.unchanged], [0, 0, first.created - 11]);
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
    assert.deepEqual(r.info.slice(0, 1), ["Team, player and transaction notes were not updated, because the player database didn't arrive."]);
    assert.equal(notesOf(vault, "league").length, 2);
    assert.equal(notesOf(vault, "team").length, 0);
    assert.equal(notesOf(vault, "transactions").length, 0);
    assert.equal(notesOf(vault, "matchup").length, 13, "matchup notes don't need the player database");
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

describe("matchup and transaction notes", () => {
  const M = "Sleeper/2026/Built Test League/Matchups";
  const TX = "Sleeper/2026/Built Test League/Transactions.md";
  const asked = (kind: string) => __requests.filter((u) => u.includes(`/league/${B}/${kind}/`)).map((u) => Number(u.slice(u.lastIndexOf("/") + 1))).sort((a, b) => a - b);

  it("a re-sync fetches only the current and previous weeks, and picks up a stat correction", async () => {
    const { vault, sync } = setup();
    serve(routes());
    await sync([built]);
    const week5 = vault.text(`${M}/W05.md`);
    const corrected = fixture<{ roster_id: number; points: number }[]>("built/matchups-13.json").map((m) => (m.roster_id === 1 ? { ...m, points: 125.5 } : m));
    serve(routes({ [`/league/${B}/matchups/13`]: ok(corrected), [`/league/${B}/matchups/5`]: ok([]) }));
    vault.writes = [];
    const r = await sync([built]);
    assert.deepEqual(asked("matchups"), [12, 13]);
    assert.deepEqual(asked("transactions"), Array.from({ length: 13 }, (_, i) => i + 1), "the transactions note is rebuilt from every week");
    assert.deepEqual([...new Set(vault.writes.map((w) => w.slice(w.indexOf(" ") + 1)))], [`${M}/W13.md`]);
    assert.match(vault.text(`${M}/W13.md`), /\| 125\.50 \|/);
    assert.equal(vault.text(`${M}/W05.md`), week5, "older weeks are written once");
    assert.equal(r.updated, 1);
  });

  it("recreates a deleted week's note, and keeps the user's text in the others", async () => {
    const { vault, sync } = setup();
    serve(routes());
    await sync([built]);
    vault.files.delete(`${M}/W04.md`);
    vault.edit(`${M}/W12.md`, (t) => t.replace("## My notes\n\n", "## My notes\n\nClose one.\n"));
    serve(routes());
    const r = await sync([built]);
    assert.deepEqual(asked("matchups"), [4, 12, 13]);
    assert.equal(r.created, 1);
    assert.ok(vault.files.has(`${M}/W04.md`));
    assert.match(vault.text(`${M}/W12.md`), /Close one\./);
  });

  it("writes every week of a season that is over, up to the last week", async () => {
    const { vault, sync } = setup();
    const after: NflState = { ...fixture<NflState>("recorded/state.json"), season: "2027", league_season: "2027", season_type: "pre", week: 0 };
    // Not renewed yet: the 2026 league stays tracked and is synced as a finished season.
    serve(routes({ "/state/nfl": ok(after), [`/user/${U}/leagues/nfl/2027`]: ok([]), [`/user/${U}/leagues/nfl/2026`]: ok([{ league_id: B }]) }));
    const r = await sync([built]);
    assert.deepEqual(r.errors, []);
    assert.deepEqual(r.renewals, []);
    // playoff_week_start 15 with 4 playoff teams: weeks 15 and 16.
    assert.equal(notesOf(vault, "matchup").length, 16);
    assert.equal(vault.frontmatter(`${M}/W16.md`)?.sleeper_week, 16);
    assert.deepEqual(asked("transactions"), Array.from({ length: 16 }, (_, i) => i + 1));
  });

  it("a league that hasn't started gets a transactions note from round 1 and no matchup notes", async () => {
    const { vault, sync } = setup();
    serve(routes());
    await sync([recorded]);
    assert.deepEqual(__requests.filter((u) => /\/(matchups|transactions)\//.test(u)).map((u) => u.slice(u.indexOf("/league/"))), [`/league/${L}/transactions/1`]);
    assert.equal(notesOf(vault, "matchup").length, 0);
    assert.match(vault.text("Sleeper/2027/Test Dynasty League/Transactions.md"), /No completed transactions yet\./);
  });

  it("links the players and teams that have notes, and writes the others as plain text", async () => {
    const { vault, sync } = setup();
    serve(routes());
    await sync([built]);
    const tx = vault.text(TX);
    assert.equal(vault.frontmatter(TX)?.sleeper_count, 4);
    assert.equal(vault.frontmatter(TX)?.sleeper_league, "[[Built Test League|Built Test League]]");
    assert.match(tx, /- \*\*2026-12-06 · Commissioner move:\*\* \[\[Team 3\|Team 3\]\] drops Player 1111\./);
    assert.match(tx, /Trade:\*\* \[\[Gridiron Gang 1\|Gridiron Gang 1\]\] gets \[\[Christian McCaffrey\|Christian McCaffrey\]\];/);
    assert.match(vault.text(`${M}/W13.md`), /\| \[\[Gridiron Gang 1\\\|Gridiron Gang 1\]\] \| 120\.42 \| \[\[Team 3\\\|Team 3\]\] \| 101\.00 \|/);
    assert.match(vault.text(`${M}/W13.md`), /No game: \[\[delta_mgr\|delta_mgr\]\]/);
  });

  it("a failed week loses only that week's note; a failed round leaves the transactions note as it was", async () => {
    const { vault, sync } = setup();
    serve(routes());
    await sync([built]);
    const before = vault.text(TX);
    const fewer = fixture<unknown[]>("built/transactions-3.json").slice(1);
    serve(routes({ [`/league/${B}/matchups/13`]: { status: 500, json: null }, [`/league/${B}/transactions/3`]: ok(fewer), [`/league/${B}/transactions/7`]: { status: 500, json: null } }));
    vault.writes = [];
    const r = await sync([built]);
    assert.deepEqual(r.errors, [
      "Built Test League (2026): week 13 matchups: Sleeper answered with an error (500). Try again later.",
      "Built Test League (2026): week 7 transactions: Sleeper answered with an error (500). Try again later.",
    ]);
    assert.equal(vault.text(TX), before);
    assert.deepEqual(vault.writes, []);
  });

  it("without the season and week, writes no matchup or transaction notes and says why", async () => {
    const { vault, sync } = setup();
    serve(routes({ "/state/nfl": { status: 500, json: null } }));
    const r = await sync([built]);
    assert.ok(r.info.includes("Matchup and transaction notes were not updated, because the season and week didn't arrive."));
    assert.equal(notesOf(vault, "matchup").length + notesOf(vault, "transactions").length, 0);
    assert.equal(notesOf(vault, "team").length, 4);
  });
});

describe("season rollover", () => {
  const N = "1300000000000000001";
  const next2027: NflState = { ...fixture<NflState>("recorded/state.json"), season: "2026", league_season: "2027", season_type: "off", week: 0 };
  const renewed = { ...fixture<Record<string, unknown>>("built/league.json"), league_id: N, season: "2027", previous_league_id: B };
  const nextRoutes = (over: Record<string, FakeResponse> = {}) => routes({
    "/state/nfl": ok(next2027),
    [`/user/${U}/leagues/nfl/2027`]: ok([{ league_id: L, season: "2027" }, { league_id: N, name: "Built Test League", season: "2027", previous_league_id: B }]),
    [`/user/${U}/leagues/nfl/2026`]: ok([{ league_id: B }]),
    [`/league/${N}`]: ok(renewed),
    [`/league/${N}/users`]: ok(fixture("built/users.json")),
    [`/league/${N}/rosters`]: ok(fixture("built/rosters.json")),
    [`/league/${N}/transactions/1`]: ok([]),
    [`/league/${N}/drafts`]: ok([]),
    [`/league/${N}/traded_picks`]: ok([]),
    ...over,
  });

  it("follows a renewed league into the new season, and leaves the old season's notes alone", async () => {
    const { vault, sync } = setup();
    serve(routes());
    await sync([built]);
    const old = new Map([...vault.files.keys()].filter((p) => p.startsWith("Sleeper/2026/")).map((p) => [p, vault.text(p)]));
    serve(nextRoutes());
    vault.writes = [];
    const r = await sync([built]);
    assert.deepEqual(r.errors, []);
    assert.deepEqual(r.renewals, [{ from: built, to: { id: N, name: "Built Test League", season: "2027" } }]);
    assert.ok(r.info.includes("Built Test League (2026) was renewed for 2027: now syncing Built Test League (2027). The old season's notes stay as they are."));
    assert.ok(__requests.every((u) => !u.includes(`/league/${B}`)), "the old league isn't fetched any more");
    assert.ok(vault.files.has("Sleeper/2027/Built Test League/Built Test League.md"));
    assert.equal(notesOf(vault, "team").filter((p) => p.startsWith("Sleeper/2027/")).length, 4);
    assert.ok(vault.writes.every((w) => !w.includes("Sleeper/2026/")), vault.writes.join("\n"));
    for (const [p, text] of old) assert.equal(vault.text(p), text, p);
    // Players now list the new season's team, not the old one.
    assert.match(vault.text("Sleeper/Players/Patrick Mahomes.md"), /Rostered by \[\[Sleeper\/2027\/Built Test League\/Teams\/Gridiron Gang 1\|Gridiron Gang 1\]\] in \[\[Sleeper\/2027\/Built Test League\/Built Test League\|Built Test League\]\]\./);
  });

  it("keeps an unrenewed league tracked, its players still rostered, without a notice", async () => {
    const { vault, sync } = setup();
    serve(nextRoutes({ [`/user/${U}/leagues/nfl/2027`]: ok([]) }));
    const r = await sync([built]);
    assert.deepEqual([r.errors, r.renewals], [[], []]);
    assert.deepEqual(r.info, ["Created Sleeper/Sleeper.base with the Standings, Players and Injuries views."]);
    assert.match(vault.text("Sleeper/Players/Patrick Mahomes.md"), /Rostered by \[\[Gridiron Gang 1/);
  });

  it("names a league added by ID whose next season can't be found", async () => {
    const { sync } = setup();
    serve(nextRoutes({ [`/user/${U}/leagues/nfl/2027`]: ok([]), [`/user/${U}/leagues/nfl/2026`]: ok([]) }));
    const r = await sync([built, recorded]);
    assert.deepEqual(r.errors, []);
    assert.ok(r.info.includes("Built Test League (2026) isn't in your Sleeper leagues, so its 2027 season can't be found automatically. Once it's renewed, add the new league by ID or link in settings."), r.info.join("\n"));
    assert.equal(r.leagues.length, 2);
  });

  it("reports a failed lookup and goes on syncing the leagues it has", async () => {
    const { sync } = setup();
    serve(nextRoutes({ [`/user/${U}/leagues/nfl/2027`]: { status: 500, json: null } }));
    const first = await sync([built]);
    assert.deepEqual(first.errors, ["New season: couldn't look for 2027 leagues: Sleeper answered with an error (500). Try again later."]);
    assert.equal(first.leagues[0].tracked.id, B);
    serve(nextRoutes({ [`/user/${U}/leagues/nfl/2027`]: ok([]), [`/user/${U}/leagues/nfl/2026`]: { status: 500, json: null } }));
    const second = await sync([built]);
    assert.deepEqual(second.errors, ["New season: couldn't read your 2026 leagues: Sleeper answered with an error (500). Try again later."]);
  });
});

describe("draft notes (0.2)", () => {
  const builtDraft = "Sleeper/2026/Built Test League/Draft.md";
  const recordedDraft = "Sleeper/2027/Test Dynasty League/Draft.md";
  const picks = fixture<Record<string, unknown>[]>("built/picks.json");

  it("writes a note for each started draft, links its picks, and says in player notes where they were drafted", async () => {
    const { vault, sync } = setup();
    serve(routes());
    const r = await sync();
    assert.deepEqual(r.errors, []);
    // The built league's 2027 draft hasn't started, so it has no note.
    assert.deepEqual(notesOf(vault, "draft").sort(), [builtDraft, recordedDraft]);
    assert.deepEqual(vault.frontmatter(builtDraft), {
      sleeper_type: "draft", sleeper_id: BD, sleeper_league: "[[Built Test League|Built Test League]]", sleeper_season: 2026,
      draft_type: "auction", draft_status: "drafting", sleeper_rounds: 3, sleeper_count: 5,
    });
    const text = vault.text(builtDraft);
    assert.match(text, /Auction draft, 4 teams, 3 rounds\. In progress: 5 picks so far\./);
    assert.match(text, /\| 1\.01 \| 1 \| \[\[Gridiron Gang 1\\\|Gridiron Gang 1\]\] \| \[\[Patrick Mahomes\\\|Patrick Mahomes\]\] \(keeper\) \| QB \| \$58 \|/);
    assert.equal(vault.frontmatter(recordedDraft)?.sleeper_count, 230);
    assert.match(vault.text(recordedDraft), /Snake draft, 10 teams, 23 rounds\. Complete\.[\s\S]*### Round 23\n/);
    const mahomes = vault.text("Sleeper/Players/Patrick Mahomes.md");
    assert.match(mahomes, /\nDrafted for \$58 by \[\[Gridiron Gang 1\|Gridiron Gang 1\]\] in \[\[Sleeper\/2026\/Built Test League\/Draft\|Built Test League 2026 Draft\]\] as a keeper\.\nDrafted 6\.05 \(55 overall\) by \[\[Team 7\|Team 7\]\] in \[\[Sleeper\/2027\/Test Dynasty League\/Draft\|Test Dynasty League 2027 Draft\]\]\.\n/);
  });

  it("a drafted player who was later dropped appears in the draft note as plain text, and no player note is created for them", async () => {
    const { vault, sync } = setup();
    serve(routes());
    await sync();
    assert.match(vault.text(builtDraft), /\| 1\.04 \| 4 \| \[\[delta_mgr\\\|delta_mgr\]\] \| Dropped Rookie \| WR \| \$1 \|/);
    assert.match(vault.text(builtDraft), /\| 2\.01 \| 5 \| Team \? \| 9998 \| {2}\| {2}\|/);
    const ids = notesOf(vault, "player").map((p) => vault.frontmatter(p)?.sleeper_id);
    assert.ok(!ids.includes("9999") && !ids.includes("9998"));
  });

  it("a draft in progress gets its new picks on the next sync; a finished draft's note is not written again", async () => {
    const { vault, sync } = setup();
    serve(routes());
    await sync();
    const more = [...picks, { pick_no: 6, round: 2, draft_slot: 3, roster_id: 3, player_id: "6794", metadata: { amount: "30" } }];
    serve(routes({ [`/draft/${BD}/picks`]: ok(more) }));
    vault.writes = [];
    const r = await sync();
    assert.deepEqual(r.errors, []);
    assert.equal(vault.frontmatter(builtDraft)?.sleeper_count, 6);
    assert.match(vault.text(builtDraft), /\| 2\.02 \| 6 \|/);
    assert.ok(!vault.writes.some((w) => w.includes(recordedDraft)), vault.writes.join("\n"));
    // A third sync with the same data writes nothing.
    vault.writes = [];
    await sync();
    assert.deepEqual(vault.writes, []);
  });

  it("a league with two drafts gets Draft.md and Draft 2.md, matched by draft_id after either is renamed", async () => {
    const { vault, sync } = setup();
    const both = fixture<Record<string, unknown>[]>("built/drafts.json").map((d) => ({ ...d, status: "complete" }));
    const later = [{ pick_no: 1, round: 1, roster_id: 2, player_id: "4046" }];
    serve(routes({ [`/league/${B}/drafts`]: ok(both), "/draft/1200000000000000202/picks": ok(later) }));
    await sync([built]);
    assert.deepEqual(notesOf(vault, "draft").sort(), ["Sleeper/2026/Built Test League/Draft 2.md", builtDraft]);
    assert.equal(vault.frontmatter("Sleeper/2026/Built Test League/Draft 2.md")?.sleeper_id, "1200000000000000202");
    vault.move(builtDraft, "Sleeper/2026/Built Test League/Our auction.md");
    vault.move("Sleeper/2026/Built Test League/Draft 2.md", "Rookie draft.md");
    serve(routes({ [`/league/${B}/drafts`]: ok(both), "/draft/1200000000000000202/picks": ok([...later, { pick_no: 2, round: 1, roster_id: 1, player_id: "4034" }]) }));
    const r = await sync([built]);
    assert.deepEqual(r.errors, []);
    assert.deepEqual(notesOf(vault, "draft").sort(), ["Rookie draft.md", "Sleeper/2026/Built Test League/Our auction.md"]);
    assert.equal(vault.frontmatter("Rookie draft.md")?.sleeper_count, 2);
  });

  it("if the drafts request fails, no player note changes, draft notes are unchanged, and the notice names the error", async () => {
    const { vault, sync } = setup();
    serve(routes());
    await sync();
    const before = new Map(notesOf(vault, "player").concat(notesOf(vault, "draft")).map((p) => [p, vault.text(p)]));
    serve(routes({ [`/league/${B}/drafts`]: { status: 500, json: null }, [`/league/${B}/rosters`]: ok(fixture<Roster[]>("built/rosters.json").map((r) => ({ ...r, players: [] }))) }));
    vault.writes = [];
    const r = await sync();
    assert.ok(r.errors.includes("Built Test League (2026): drafts: Sleeper answered with an error (500). Try again later."), r.errors.join("\n"));
    assert.ok(r.info.includes("Player notes were not updated, because some leagues' data didn't arrive."));
    for (const [p, text] of before) assert.equal(vault.text(p), text, p);
  });

  it("a failed draft's picks lose only that draft's note, and player notes wait for them", async () => {
    const { vault, sync } = setup();
    serve(routes({ [`/draft/${BD}/picks`]: { status: 503, json: null } }));
    const r = await sync();
    assert.ok(r.errors.includes("Built Test League (2026): draft picks: Sleeper answered with an error (503). Try again later."), r.errors.join("\n"));
    assert.deepEqual(notesOf(vault, "draft"), [recordedDraft]);
    assert.equal(notesOf(vault, "player").length, 0);
  });

  it("keeps the user's text and properties in a draft note", async () => {
    const { vault, sync } = setup();
    serve(routes());
    await sync([built]);
    vault.edit(builtDraft, (t) => t.replace("---\n\n", "my_grade: B+\n---\n\nMy intro.\n\n").replace("## My notes\n", "## My notes\n\nReached for the QB.\n"));
    serve(routes({ [`/draft/${BD}/picks`]: ok(picks.slice(0, 2)) }));
    await sync([built]);
    const text = vault.text(builtDraft);
    assert.equal(vault.frontmatter(builtDraft)?.my_grade, "B+");
    assert.equal(vault.frontmatter(builtDraft)?.sleeper_count, 2);
    assert.match(text, /My intro\.\n/);
    assert.match(text, /Reached for the QB\.\n/);
  });

  it("team notes list future picks: every round for a dynasty league, only traded picks otherwise (0.2)", async () => {
    const { vault, sync } = setup();
    serve(routes());
    const r = await sync();
    assert.deepEqual(r.errors, []);
    const dynastyTeam = notesOf(vault, "team").find((p) => vault.frontmatter(p)?.sleeper_id === `${L}:1`) as string;
    assert.match(vault.text(dynastyTeam), /### Draft picks\n\n- 2028: round 1, round 2, round 3\n- 2029: round 1, round 2, round 3\n- 2030: round 1, round 2, round 3\n/);
    const bravo = notesOf(vault, "team").find((p) => vault.frontmatter(p)?.sleeper_id === `${B}:2`) as string;
    assert.match(vault.text(bravo), /### Draft picks\n\n- 2027: round 1 \(\[\[Sleeper\/2026\/Built Test League\/Teams\/Team 3\|Team 3\]\]'s pick\)\n\nTraded away: 2031 round 1 to \[\[Sleeper\/2026\/Built Test League\/Teams\/Team 3\|Team 3\]\]\.\n/);
    // A league that isn't dynasty lists only traded picks: each built team traded at least one.
    const four = notesOf(vault, "team").find((p) => vault.frontmatter(p)?.sleeper_id === `${B}:4`) as string;
    assert.match(vault.text(four), /### Draft picks\n\n- 2028: round 2 \(/);
    const three = notesOf(vault, "team").find((p) => vault.frontmatter(p)?.sleeper_id === `${B}:3`) as string;
    assert.match(vault.text(three), /### Draft picks\n\n- 2031: round 1 \([^\n]*bravo_mgr\]\]'s pick\)\n\nTraded away: 2027 round 1 to [^\n]*bravo_mgr\]\]\.\n/);
    // The transaction log links the original team of a traded pick.
    assert.match(vault.text("Sleeper/2026/Built Test League/Transactions.md"), /2027 round 1 \(\[\[Sleeper\/2026\/Built Test League\/Teams\/Team 3\|Team 3\]\]'s pick\)/);
  });

  it("if a league's traded picks fail, its team notes wait and the notice says why (0.2)", async () => {
    const { vault, sync } = setup();
    serve(routes());
    await sync();
    const teams = new Map(notesOf(vault, "team").map((p) => [p, vault.text(p)]));
    serve(routes({ [`/league/${B}/traded_picks`]: { status: 500, json: null }, [`/league/${B}/rosters`]: ok(fixture<Roster[]>("built/rosters.json").map((x) => ({ ...x, settings: { ...x.settings, wins: 0 } }))) }));
    const r = await sync();
    assert.ok(r.errors.includes("Built Test League (2026): traded picks: Sleeper answered with an error (500). Try again later."), r.errors.join("\n"));
    assert.ok(r.info.includes("Built Test League: team notes were not updated, because its draft picks didn't arrive."), r.info.join("\n"));
    for (const [p, text] of teams) if (p.includes("2026/")) assert.equal(vault.text(p), text, p);
    // The other league's team notes still sync.
    assert.ok(notesOf(vault, "team").some((p) => p.includes("2027/")));
  });

});
