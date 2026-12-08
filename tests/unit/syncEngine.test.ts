import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { __requests } from "obsidian";
import { fixture, serve } from "../helpers";
import { SLEEPER_API, SleeperClient } from "../../src/sleeper/client";
import { fetchLeagues, SyncLock, syncNotice, type SyncResult } from "../../src/sync/syncEngine";

const L = "1100000000000000001";
const B = "1200000000000000001";
const client = () => new SleeperClient({ retries: 0, sleep: async () => {} });
const ok = (json: unknown) => ({ status: 200, json });
const recorded = { id: L, name: "Test Dynasty League", season: "2027" };
const built = { id: B, name: "Built League", season: "2026" };
const routes = {
  "/state/nfl": ok(fixture("recorded/state.json")),
  [`/league/${L}`]: ok(fixture("recorded/league.json")),
  [`/league/${L}/users`]: ok(fixture("recorded/users.json")),
  [`/league/${L}/rosters`]: ok(fixture("recorded/rosters.json")),
  [`/league/${B}`]: ok(fixture("built/league.json")),
  [`/league/${B}/users`]: ok(fixture("built/users.json")),
  [`/league/${B}/rosters`]: ok(fixture("built/rosters.json")),
};

describe("fetchLeagues", () => {
  it("fetches state/nfl and every tracked league's settings, managers and rosters, and writes nothing", async () => {
    serve(routes);
    const r = await fetchLeagues(client(), [recorded, built]);
    assert.deepEqual([r.created, r.updated, r.unchanged, r.errors, r.duplicates], [0, 0, 0, [], []]);
    assert.equal(r.state?.league_season, "2026");
    assert.deepEqual(r.leagues.map((l) => [l.tracked.id, l.league.name, l.users.length, l.rosters.length]), [
      [L, "Test Dynasty League", 1, 10],
      [B, "Built Test League", 4, 4],
    ]);
    assert.deepEqual(new Set(__requests.map((u) => u.slice(SLEEPER_API.length))), new Set(Object.keys(routes)));
  });

  it("with no tracked leagues, only reads state/nfl", async () => {
    serve(routes);
    const r = await fetchLeagues(client(), []);
    assert.deepEqual(r.leagues, []);
    assert.deepEqual(__requests, [SLEEPER_API + "/state/nfl"]);
  });

  it("keeps going when one league's request fails, naming the league and what failed", async () => {
    serve({ ...routes, [`/league/${B}/rosters`]: { status: 500, json: null } });
    const r = await fetchLeagues(client(), [recorded, built]);
    assert.deepEqual(r.leagues.map((l) => l.tracked.id), [L]);
    assert.equal(r.errors.length, 1);
    assert.match(r.errors[0], /^Built League \(2026\): rosters: .*500/);
  });

  it("lists every failed request of a league", async () => {
    serve({ ...routes, [`/league/${B}`]: { status: 503, json: null }, [`/league/${B}/users`]: { status: 429, json: null } });
    const r = await fetchLeagues(client(), [built]);
    assert.deepEqual(r.leagues, []);
    assert.equal(r.errors.length, 2);
    assert.match(r.errors[0], /^Built League \(2026\): settings: .*503/);
    assert.match(r.errors[1], /^Built League \(2026\): managers: .*429/);
  });

  it("gives one line for a league that no longer exists", async () => {
    serve(routes);
    const gone = { id: "999", name: "Gone", season: "" };
    const r = await fetchLeagues(client(), [gone]);
    assert.deepEqual(r.errors, ["Gone: Sleeper has no league with this ID any more. Remove it in settings."]);
  });

  it("reports a failed or empty state/nfl and still fetches the leagues", async () => {
    serve({ ...routes, "/state/nfl": { status: 502, json: null } });
    let r = await fetchLeagues(client(), [built]);
    assert.equal(r.state, null);
    assert.equal(r.leagues.length, 1);
    assert.match(r.errors[0], /^Season and week: .*502/);
    serve({ ...routes, "/state/nfl": ok(null) });
    r = await fetchLeagues(client(), [built]);
    assert.deepEqual(r.errors, ["Season and week: Sleeper sent nothing."]);
  });
});

describe("syncNotice", () => {
  const base: SyncResult = { created: 0, updated: 0, unchanged: 0, duplicates: [], errors: [], missingMarkers: [], info: [], state: null, leagues: [] };

  it("shows the counts", () => {
    assert.equal(syncNotice(base), "Sleeper sync: 0 created, 0 updated, 0 unchanged, 0 errors, 0 duplicates.");
  });

  it("lists duplicates and errors, singular and plural", () => {
    assert.equal(syncNotice({ ...base, created: 2, updated: 1, unchanged: 5, duplicates: ["Sleeper/a.md"], errors: ["one"] }),
      "Sleeper sync: 2 created, 1 updated, 5 unchanged, 1 error, 1 duplicate.\nDuplicates (left alone):\n• Sleeper/a.md\nErrors:\n• one");
    assert.match(syncNotice({ ...base, errors: ["a", "b"], duplicates: ["x", "y"] }), /2 errors, 2 duplicates\./);
    assert.equal(syncNotice({ ...base, info: ["Created the base."], missingMarkers: ["a.md"] }),
      "Sleeper sync: 0 created, 0 updated, 0 unchanged, 0 errors, 0 duplicates.\nCreated the base.\nMarkers deleted, so only properties were updated:\n• a.md");
  });
});

describe("SyncLock", () => {
  it("refuses a second run while one is running, and frees itself after", async () => {
    const lock = new SyncLock();
    let release!: () => void;
    const first = lock.run(() => new Promise<void>((r) => { release = r; }));
    assert.equal(lock.busy, true);
    assert.equal(await lock.run(async () => { assert.fail("should not run"); }), false);
    release();
    assert.equal(await first, true);
    assert.equal(lock.busy, false);
  });

  it("frees itself when the task throws", async () => {
    const lock = new SyncLock();
    await assert.rejects(lock.run(async () => { throw new Error("x"); }));
    assert.equal(lock.busy, false);
    assert.equal(await lock.run(async () => {}), true);
  });
});
