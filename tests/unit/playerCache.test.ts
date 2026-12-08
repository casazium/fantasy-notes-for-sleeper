import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { __requests } from "obsidian";
import { fixture, serve } from "../helpers";
import { SleeperClient } from "../../src/sleeper/client";
import { PLAYER_CACHE_MS, PlayerCache, trimPlayers, type PlayerStore } from "../../src/sleeper/playerCache";

const client = () => new SleeperClient({ retries: 0, sleep: async () => {} });
const memoryStore = (initial: string | null = null) => {
  const s = { text: initial, writes: 0 };
  const store: PlayerStore = { read: async () => s.text, write: async (t) => { s.text = t; s.writes++; } };
  return { s, store };
};
const players = { "4046": { first_name: "Patrick", last_name: "Mahomes", position: "QB", team: "KC", injury_status: null, age: 31, fantasy_positions: ["QB"] } };

describe("trimPlayers", () => {
  it("keeps only the five fields with values, and skips entries that aren't objects", () => {
    assert.deepEqual(trimPlayers({ ...players, bad: null as never, num: 5 as never, empty: { first_name: "" } }), {
      "4046": { first_name: "Patrick", last_name: "Mahomes", position: "QB", team: "KC" },
      empty: {},
    });
  });

  it("makes the recorded players file much smaller", () => {
    const all = fixture<Record<string, never>>("recorded/players.json");
    assert.ok(JSON.stringify(trimPlayers(all)).length < JSON.stringify(all).length / 3);
  });
});

describe("PlayerCache", () => {
  it("fetches once, then uses the copy for 24 hours, then fetches again", async () => {
    serve({ "/players/nfl": { status: 200, json: players } });
    let now = 1_000_000;
    const { s, store } = memoryStore();
    const cache = new PlayerCache(store, () => now);
    const first = await cache.get(client());
    assert.ok("players" in first && first.refreshed && first.players["4046"].last_name === "Mahomes");
    assert.equal(s.writes, 1);
    now += PLAYER_CACHE_MS - 1;
    const second = await cache.get(client());
    assert.ok("players" in second && !second.refreshed);
    assert.equal(__requests.length, 1, "a second sync within 24 hours makes no request to /players/nfl");
    now += 1;
    const third = await cache.get(client());
    assert.ok("players" in third && third.refreshed);
    assert.equal(__requests.length, 2);
  });

  it("reads the saved copy after a restart without a request", async () => {
    serve({});
    const saved = JSON.stringify({ fetchedAt: 5000, players: { "1": { last_name: "Saved" } } });
    const cache = new PlayerCache(memoryStore(saved).store, () => 6000);
    const r = await cache.get(client());
    assert.ok("players" in r && r.players["1"].last_name === "Saved" && r.fetchedAt === 5000);
    assert.equal(__requests.length, 0);
  });

  it("refetches when the saved copy is from the future, unreadable or the wrong shape", async () => {
    for (const saved of [JSON.stringify({ fetchedAt: 9_999_999, players: {} }), "{not json", JSON.stringify({ fetchedAt: "x" }), JSON.stringify({ fetchedAt: 1, players: null })]) {
      serve({ "/players/nfl": { status: 200, json: players } });
      const r = await new PlayerCache(memoryStore(saved).store, () => 6000).get(client());
      assert.ok("players" in r && r.refreshed, saved);
    }
  });

  it("uses an old copy with a warning when the refresh fails", async () => {
    serve({ "/players/nfl": { status: 503, json: null } });
    const saved = JSON.stringify({ fetchedAt: 0, players: { "1": { last_name: "Old" } } });
    const r = await new PlayerCache(memoryStore(saved).store, () => PLAYER_CACHE_MS * 2).get(client());
    assert.ok("players" in r && r.players["1"].last_name === "Old" && !r.refreshed);
    assert.match((r as { warning: string }).warning, /older copy.*503/);
  });

  it("is an error with no copy and a failed or empty response", async () => {
    serve({ "/players/nfl": { status: 500, json: null } });
    const failed = await new PlayerCache(memoryStore().store).get(client());
    assert.ok("error" in failed && /^Player database: .*500/.test(failed.error));
    serve({ "/players/nfl": { status: 200, json: {} } });
    const empty = await new PlayerCache(memoryStore().store).get(client());
    assert.deepEqual(empty, { error: "Player database: Sleeper sent an empty player list." });
  });

  it("still returns the players when the copy can't be read or saved", async () => {
    serve({ "/players/nfl": { status: 200, json: players } });
    const store: PlayerStore = { read: () => Promise.reject(new Error("no read")), write: () => Promise.reject(new Error("disk full")) };
    const r = await new PlayerCache(store).get(client());
    assert.ok("players" in r && r.refreshed);
    assert.equal((r as { warning: string }).warning, "Player database: couldn't save the copy (disk full).");
  });
});
