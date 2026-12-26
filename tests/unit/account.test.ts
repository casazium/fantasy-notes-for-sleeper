import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { __requests } from "obsidian";
import { fixture, serve } from "../helpers";
import { SleeperClient, SleeperError } from "../../src/sleeper/client";
import { checkUsername, errorText, loadPickerSeasons, lookupLeague, toTracked, withTracked } from "../../src/sleeper/account";
import { INVALID_LEAGUE_MESSAGE } from "../../src/sleeper/derive";

const L = "1100000000000000001";
const U = "1100000000000000101";
const client = () => new SleeperClient({ retries: 0, sleep: async () => {} });
const state = fixture("recorded/state.json");
const ok = (json: unknown) => ({ status: 200, json });

describe("errorText", () => {
  it("explains network failures, HTTP errors and anything else", () => {
    assert.match(errorText(new SleeperError("x", 0)), /Couldn't reach Sleeper/);
    assert.match(errorText(new SleeperError("x", 503)), /error \(503\)/);
    assert.equal(errorText(new Error("boom")), "boom");
    assert.equal(errorText("plain"), "plain");
  });
});

describe("checkUsername", () => {
  it("resolves a username to its user ID", async () => {
    serve({ "/user/test_manager": ok(fixture("recorded/user.json")) });
    assert.deepEqual(await checkUsername(client(), " test_manager "), { user: { username: "test_manager", userId: U, displayName: "test_manager" } });
  });

  it("falls back to the typed name when Sleeper leaves out the username and display name", async () => {
    serve({ "/user/someone": ok({ user_id: "9" }) });
    assert.deepEqual(await checkUsername(client(), "someone"), { user: { username: "someone", userId: "9", displayName: "someone" } });
    serve({ "/user/someone": ok({ user_id: "9", username: "someone" }) });
    assert.deepEqual(await checkUsername(client(), "someone"), { user: { username: "someone", userId: "9", displayName: "someone" } });
  });

  it("makes no request for an empty name", async () => {
    serve({});
    assert.deepEqual(await checkUsername(client(), "  "), { error: "Enter your Sleeper username." });
    assert.equal(__requests.length, 0);
  });

  it("says when there is no such user (Sleeper answers 200 with null)", async () => {
    serve({ "/user/nobody": ok(null) });
    assert.deepEqual(await checkUsername(client(), "nobody"), { error: 'There is no Sleeper user named "nobody".' });
    serve({ "/user/nobody": ok({ username: "nobody" }) });
    assert.ok("error" in await checkUsername(client(), "nobody"));
  });

  it("reports a failed request", async () => {
    serve({ "/user/x": { status: 500, json: null } });
    const r = await checkUsername(client(), "x");
    assert.ok("error" in r && /500/.test(r.error));
  });
});

describe("loadPickerSeasons", () => {
  it("lists the seasons before, at and after league_season, newest first", async () => {
    serve({
      "/state/nfl": ok(state),
      [`/user/${U}/leagues/nfl/2027`]: ok(fixture("recorded/leagues.json")),
      [`/user/${U}/leagues/nfl/2026`]: ok([{ league_id: "3", name: "Zeta", season: "2026" }, { league_id: "2", name: "Alpha" }, { name: "No ID" }]),
      [`/user/${U}/leagues/nfl/2025`]: ok([]),
    });
    const r = await loadPickerSeasons(client(), U);
    assert.deepEqual(r.errors, []);
    assert.deepEqual(r.seasons, [
      { season: "2027", leagues: [{ id: L, name: "Test Dynasty League", season: "2027" }] },
      { season: "2026", leagues: [{ id: "2", name: "Alpha", season: "2026" }, { id: "3", name: "Zeta", season: "2026" }] },
      { season: "2025", leagues: [] },
    ]);
  });

  it("keeps the seasons that loaded when one fails", async () => {
    serve({
      "/state/nfl": ok(state),
      [`/user/${U}/leagues/nfl/2027`]: ok(fixture("recorded/leagues.json")),
      [`/user/${U}/leagues/nfl/2026`]: { status: 500, json: null },
      [`/user/${U}/leagues/nfl/2025`]: ok([]),
    });
    const r = await loadPickerSeasons(client(), U);
    assert.deepEqual(r.seasons.map((s) => s.season), ["2027", "2025"]);
    assert.equal(r.errors.length, 1);
    assert.match(r.errors[0], /^2026: .*500/);
  });

  it("reports a failed or empty state/nfl", async () => {
    serve({ "/state/nfl": { status: 503, json: null } });
    let r = await loadPickerSeasons(client(), U);
    assert.equal(r.seasons.length, 0);
    assert.match(r.errors[0], /503/);
    serve({ "/state/nfl": ok({ season: "2026" }) });
    r = await loadPickerSeasons(client(), U);
    assert.match(r.errors[0], /which season/);
    serve({ "/state/nfl": ok(null) });
    r = await loadPickerSeasons(client(), U);
    assert.match(r.errors[0], /which season/);
  });
});

describe("withTracked", () => {
  const listed = [
    { season: "2027", leagues: [{ id: "1", name: "Listed", season: "2027" }] },
    { season: "2026", leagues: [] },
  ];

  it("adds tracked leagues the list doesn't show, in their season and by name", () => {
    const tracked = [
      { id: "1", name: "Listed", season: "2027" },
      { id: "5", name: "Added", season: "2027" },
      { id: "6", name: "Old", season: "2024" },
      { id: "7", name: "Unknown", season: "" },
    ];
    assert.deepEqual(withTracked(listed, tracked), [
      { season: "2027", leagues: [{ id: "5", name: "Added", season: "2027" }, { id: "1", name: "Listed", season: "2027" }] },
      { season: "2026", leagues: [] },
      { season: "2024", leagues: [{ id: "6", name: "Old", season: "2024" }] },
      { season: "", leagues: [{ id: "7", name: "Unknown", season: "" }] },
    ]);
    assert.equal(listed[0].leagues.length, 1, "the input is not changed");
  });

  it("orders leagues with the same name by ID", () => {
    const r = withTracked([], [{ id: "9", name: "Same", season: "2026" }, { id: "8", name: "Same", season: "2026" }]);
    assert.deepEqual(r[0].leagues.map((l) => l.id), ["8", "9"]);
  });
});

describe("toTracked", () => {
  it("names and seasons a league, or skips one with no ID", () => {
    assert.deepEqual(toTracked({ league_id: "4", season: "2026" }), { id: "4", name: "League 4", season: "2026" });
    assert.deepEqual(toTracked({ league_id: "4", name: "N" }), { id: "4", name: "N", season: "" });
    assert.equal(toTracked({ name: "N" }), null);
  });
});

describe("lookupLeague", () => {
  it("finds a league by ID or by its address", async () => {
    serve({ [`/league/${L}`]: ok(fixture("recorded/league.json")) });
    const want = { league: { id: L, name: "Test Dynasty League", season: "2027" } };
    assert.deepEqual(await lookupLeague(client(), L), want);
    assert.deepEqual(await lookupLeague(client(), `https://sleeper.com/leagues/${L}/team`), want);
    assert.deepEqual(await lookupLeague(client(), `https://sleeper.com/beta/leagues/${L}`), want);
  });

  it("uses the pasted ID when the response leaves it out", async () => {
    serve({ "/league/42": ok({ name: "Bare" }) });
    assert.deepEqual(await lookupLeague(client(), "42"), { league: { id: "42", name: "Bare", season: "" } });
  });

  it("rejects a league of another sport", async () => {
    serve({ "/league/42": ok({ league_id: "42", name: "Hoops", season: "2026", sport: "nba" }) });
    assert.deepEqual(await lookupLeague(client(), "42"), { error: '"Hoops" isn\'t an NFL league. Only NFL leagues can be synced.' });
  });

  it("rejects an invite link without a request", async () => {
    serve({});
    assert.deepEqual(await lookupLeague(client(), "https://sleeper.com/i/AbCdEf"), { error: INVALID_LEAGUE_MESSAGE });
    assert.equal(__requests.length, 0);
  });

  it("says when no league has the ID (Sleeper answers 404)", async () => {
    serve({});
    assert.deepEqual(await lookupLeague(client(), "123"), { error: "There is no Sleeper league with the ID 123." });
  });

  it("reports a failed request", async () => {
    serve({ "/league/123": { status: 502, json: null } });
    const r = await lookupLeague(client(), "123");
    assert.ok("error" in r && /502/.test(r.error));
  });
});
