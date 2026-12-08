import { beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { __requests } from "obsidian";
import { fixture, serve } from "../helpers";
import { SLEEPER_API, SleeperClient, SleeperError } from "../../src/sleeper/client";
import type { League, Roster } from "../../src/sleeper/types";

const L = "1100000000000000001";
const U = "1100000000000000101";
const waits: number[] = [];
const client = (o = {}) => new SleeperClient({ sleep: async (ms) => { waits.push(ms); }, ...o });

beforeEach(() => { waits.length = 0; });

describe("SleeperClient endpoints", () => {
  it("reads each endpoint from the recorded responses", async () => {
    serve({
      "/state/nfl": { status: 200, json: fixture("recorded/state.json") },
      "/user/test_manager": { status: 200, json: fixture("recorded/user.json") },
      [`/user/${U}/leagues/nfl/2027`]: { status: 200, json: fixture("recorded/leagues.json") },
      [`/league/${L}`]: { status: 200, json: fixture("recorded/league.json") },
      [`/league/${L}/rosters`]: { status: 200, json: fixture("recorded/rosters.json") },
      [`/league/${L}/users`]: { status: 200, json: fixture("recorded/users.json") },
      [`/league/${L}/matchups/1`]: { status: 200, json: fixture("recorded/matchups-1.json") },
      [`/league/${L}/transactions/1`]: { status: 200, json: fixture("recorded/transactions-1.json") },
      "/players/nfl": { status: 200, json: fixture("recorded/players.json") },
      [`/league/${L}/drafts`]: { status: 200, json: fixture("recorded/drafts.json") },
      ["/draft/1100000000000000201/picks"]: { status: 200, json: fixture("recorded/picks.json") },
      [`/league/${L}/traded_picks`]: { status: 200, json: fixture("built/traded-picks.json") },
    });
    const c = client();
    assert.equal((await c.getState())?.season, "2026");
    assert.equal((await c.getUser("  test_manager "))?.user_id, U);
    assert.deepEqual((await c.getUserLeagues(U, 2027)).map((l) => l.league_id), [L]);
    assert.equal((await c.getLeague(L))?.name, "Test Dynasty League");
    assert.equal((await c.getRosters(L)).length, 10);
    assert.equal((await c.getLeagueUsers(L))[0].display_name, "test_manager");
    assert.equal((await c.getMatchups(L, 1)).length, 10);
    assert.deepEqual(await c.getTransactions(L, 1), []);
    assert.equal((await c.getPlayers())["4046"]?.position, "QB");
    assert.deepEqual((await c.getDrafts(L)).map((d) => [d.draft_id, d.type, d.status]), [["1100000000000000201", "snake", "complete"]]);
    assert.equal((await c.getDraftPicks("1100000000000000201")).length, 230);
    assert.equal((await c.getTradedPicks(L)).length, 5);
    assert.ok(__requests.every((u) => u.startsWith(SLEEPER_API + "/")));
  });

  it("returns null for a user or league that doesn't exist", async () => {
    serve({ "/user/nobody": { status: 200, json: null } });
    assert.equal(await client().getUser("nobody"), null);
    assert.equal(await client().getLeague("1"), null); // Sleeper answers 404 with a null body
    assert.deepEqual(waits, []);
  });

  it("escapes user input in paths", async () => {
    serve({});
    await client().getUser("a/b c");
    await client().getLeague("1/../2");
    assert.deepEqual(__requests, [`${SLEEPER_API}/user/a%2Fb%20c`, `${SLEEPER_API}/league/1%2F..%2F2`]);
  });

  it("treats a body of the wrong shape as empty", async () => {
    serve({
      [`/league/${L}/rosters`]: { status: 200, json: { not: "a list" } },
      [`/league/${L}/users`]: { status: 200, json: [null, 3, { user_id: "x" }] },
      [`/league/${L}`]: { status: 200, json: ["a list"] },
      "/players/nfl": { status: 200, json: [] },
      "/state/nfl": { status: 200, json: null },
    });
    const c = client();
    assert.deepEqual(await c.getRosters(L), []);
    assert.deepEqual(await c.getLeagueUsers(L), [{ user_id: "x" }]);
    assert.equal(await c.getLeague(L), null);
    assert.deepEqual(await c.getPlayers(), {});
    assert.equal(await c.getState(), null);
  });
});

describe("SleeperClient errors and retries", () => {
  it("retries 429 and 5xx with doubling waits, then succeeds", async () => {
    const answers = [429, 503, 200];
    serve({ "/state/nfl": () => { const status = answers.shift() as number; return { status, json: status === 200 ? { season: "2026" } : null }; } });
    assert.equal((await client({ baseDelayMs: 100 }).getState())?.season, "2026");
    assert.deepEqual(waits, [100, 200]);
  });

  it("waits with a real timer by default", async () => {
    const answers = [502, 200];
    serve({ "/state/nfl": () => { const status = answers.shift() as number; return { status, json: { season: "2026" } }; } });
    assert.equal((await new SleeperClient({ baseDelayMs: 1 }).getState())?.season, "2026");
  });

  it("gives up after the last retry with the status", async () => {
    serve({ "/state/nfl": { status: 500, json: null } });
    await assert.rejects(client({ retries: 2 }).getState(), (e) => e instanceof SleeperError && e.status === 500 && /returned 500/.test(e.message));
    assert.equal(__requests.length, 3);
  });

  it("doesn't retry other errors, and a 404 throws where null isn't expected", async () => {
    serve({ [`/league/${L}/rosters`]: { status: 403, json: null } });
    await assert.rejects(client().getRosters(L), (e) => e instanceof SleeperError && e.status === 403);
    await assert.rejects(client().getLeagueUsers(L), (e) => e instanceof SleeperError && e.status === 404);
    assert.equal(__requests.length, 2);
    assert.deepEqual(waits, []);
  });

  it("retries network errors and reports them as status 0", async () => {
    serve({ "/state/nfl": () => { throw new Error("offline"); } });
    await assert.rejects(client({ retries: 1 }).getState(), (e) => e instanceof SleeperError && e.status === 0 && /Couldn't reach Sleeper/.test(e.message));
    assert.equal(waits.length, 1);
  });

  it("rejects a body that isn't JSON without retrying", async () => {
    serve({ "/state/nfl": { status: 200, text: "<html>maintenance</html>" } });
    await assert.rejects(client().getState(), (e) => e instanceof SleeperError && /isn't JSON/.test(e.message));
    assert.equal(__requests.length, 1);
  });
});

describe("SleeperClient concurrency", () => {
  it("has at most four requests in flight", async () => {
    let inFlight = 0;
    let most = 0;
    const route = async () => {
      most = Math.max(most, ++inFlight);
      await new Promise((r) => setTimeout(r, 5));
      inFlight--;
      return { status: 200, json: [] as Roster[] };
    };
    const routes: Record<string, typeof route> = {};
    for (let i = 0; i < 12; i++) routes[`/league/${i}/rosters`] = route;
    serve(routes);
    const c = client();
    const results = await Promise.all(Array.from({ length: 12 }, (_, i) => c.getRosters(String(i))));
    assert.equal(results.length, 12);
    assert.equal(most, 4);
  });

  it("frees the slot when a request fails", async () => {
    serve({ "/league/1": { status: 400, json: null }, "/league/2": { status: 200, json: { name: "two" } as League } });
    const c = client({ concurrency: 1 });
    const [a, b] = await Promise.allSettled([c.getLeague("1"), c.getLeague("2")]);
    assert.equal(a.status, "rejected");
    assert.deepEqual(b, { status: "fulfilled", value: { name: "two" } });
  });
});
