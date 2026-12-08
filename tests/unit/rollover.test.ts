import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { applyRenewals, findRenewals, olderLeagues } from "../../src/sync/rollover";

const a = { id: "1", name: "Alpha", season: "2026" };
const b = { id: "2", name: "Beta", season: "2027" };
const c = { id: "3", name: "Gamma", season: "" };

describe("olderLeagues", () => {
  it("is the tracked leagues from a season before league_season", () => {
    assert.deepEqual(olderLeagues([a, b, c], 2027), [a]);
    assert.deepEqual(olderLeagues([a, b, c], 2028), [a, b]);
    assert.deepEqual(olderLeagues([a, b], NaN), []);
  });
});

describe("findRenewals", () => {
  it("follows previous_league_id, and leaves the rest", () => {
    const current = [
      { league_id: "9", name: "Alpha 2027", season: "2027", previous_league_id: "1" },
      { league_id: "8", name: "Other", season: "2027", previous_league_id: "7" },
      { name: "No ID", previous_league_id: "2" },
    ];
    assert.deepEqual(findRenewals([a, b], current), [{ from: a, to: { id: "9", name: "Alpha 2027", season: "2027" } }]);
    assert.deepEqual(findRenewals([a], []), []);
  });
});

describe("applyRenewals", () => {
  it("replaces a renewed league in place, once, and keeps everything else", () => {
    const to = { id: "9", name: "Alpha 2027", season: "2027" };
    assert.deepEqual(applyRenewals([b, a, c], [{ from: a, to }]), [b, to, c]);
    // The user already tracks the new league: it isn't listed twice.
    assert.deepEqual(applyRenewals([a, to], [{ from: a, to }]), [to]);
    // The user untracked the old league during the sync: nothing comes back.
    assert.deepEqual(applyRenewals([b], [{ from: a, to }]), [b]);
  });
});
