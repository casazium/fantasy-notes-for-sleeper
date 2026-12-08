import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { fixture } from "../helpers";
import {
  FUTURE_SEASONS, auctionPrice, draftOrder, draftTeams, futurePicks, isDynasty, pickLabel, seasonDraftStarted,
  selectionName, selectionRosterId, startedDrafts, teamPicks,
} from "../../src/sleeper/drafts";
import type { Draft, DraftPick, DraftSelection, League, Player } from "../../src/sleeper/types";

const recordedDrafts = fixture<Draft[]>("recorded/drafts.json");
const recordedPicks = fixture<DraftSelection[]>("recorded/picks.json");
const recordedLeague = fixture<League>("recorded/league.json");
const recordedPlayers = fixture<Record<string, Player>>("recorded/players.json");
const builtDrafts = fixture<Draft[]>("built/drafts.json");
const builtPicks = fixture<DraftSelection[]>("built/picks.json");
const builtLeague = fixture<League>("built/league.json");
const traded = fixture<DraftPick[]>("built/traded-picks.json");

describe("which drafts get a note", () => {
  it("the test league's one complete draft is its Draft note", () => {
    const d = startedDrafts(recordedDrafts);
    assert.deepEqual(d.map((x) => [x.id, x.noteName]), [["1100000000000000201", "Draft"]]);
  });

  it("a draft before it starts gets no note, and drafts are numbered oldest first by created", () => {
    // The list is most recent first; the 2027 draft hasn't started.
    assert.deepEqual(startedDrafts(builtDrafts).map((x) => [x.id, x.noteName]), [["1200000000000000201", "Draft"]]);
    const started = builtDrafts.map((d) => ({ ...d, status: "complete" }));
    assert.deepEqual(startedDrafts(started).map((x) => x.noteName), ["Draft", "Draft 2"]);
    // A draft keeps its number when an older one hasn't started yet.
    const onlyNewer = builtDrafts.map((d) => ({ ...d, status: d.season === "2027" ? "drafting" : "pre_draft" }));
    assert.deepEqual(startedDrafts(onlyNewer).map((x) => x.noteName), ["Draft 2"]);
  });

  it("ignores drafts without an ID, and orders drafts with the same created time by ID", () => {
    const d = startedDrafts([
      { draft_id: "b", status: "complete" }, { status: "complete" }, { draft_id: "", status: "complete" }, { draft_id: "a", status: "drafting" },
    ]);
    assert.deepEqual(d.map((x) => [x.id, x.noteName]), [["a", "Draft"], ["b", "Draft 2"]]);
  });

  it("knows whether a season's draft has started", () => {
    assert.equal(seasonDraftStarted(recordedDrafts, "2027"), true);
    assert.equal(seasonDraftStarted(builtDrafts, "2026"), true);
    assert.equal(seasonDraftStarted(builtDrafts, 2027), false); // pre_draft
    assert.equal(seasonDraftStarted(builtDrafts, "2028"), false);
    assert.equal(seasonDraftStarted([{ season: "2026" }], "2026"), false); // no status
  });
});

describe("picks", () => {
  it("are in draft order, and a recorded snake draft labels each pick within its round", () => {
    const order = draftOrder(recordedPicks);
    assert.equal(order.length, 230);
    const teams = draftTeams(recordedDrafts[0], order);
    assert.equal(teams, 10);
    assert.deepEqual(order.slice(0, 2).map((p) => pickLabel(p.round, p.pick_no as number, teams)), ["1.01", "1.02"]);
    const p13 = order[12];
    assert.equal(pickLabel(p13.round, 13, teams), "2.03");
    assert.equal(pickLabel(order[229].round, 230, teams), "23.10");
  });

  it("drop entries without a pick number, and sort the rest", () => {
    assert.deepEqual(draftOrder([{ pick_no: 3 }, {}, { pick_no: 0 }, { pick_no: 1 }]).map((p) => p.pick_no), [1, 3]);
    assert.deepEqual(draftOrder(builtPicks).map((p) => p.pick_no), [1, 2, 3, 4, 5]);
  });

  it("count teams from the draft's settings, else its highest draft slot", () => {
    assert.equal(draftTeams({ settings: { teams: 12 } }, []), 12);
    assert.equal(draftTeams({}, builtPicks), 4);
    assert.equal(draftTeams({ settings: { teams: 0 } }, [{ draft_slot: 2 }, {}, { draft_slot: 6 }]), 6);
    assert.equal(draftTeams({ settings: null }, []), 0);
  });

  it("fall back to the overall pick number when the round doesn't place it", () => {
    assert.equal(pickLabel(undefined, 7, 10), "7");
    assert.equal(pickLabel(0, 7, 10), "7");
    assert.equal(pickLabel(1, 7, 0), "7");
    assert.equal(pickLabel(1, 11, 10), "11"); // not in round 1 of a 10-team draft
    assert.equal(pickLabel(3, 12, 4), "3.04");
  });

  it("take the picking team from roster_id, a number or a string of digits", () => {
    assert.deepEqual(builtPicks.map(selectionRosterId), [1, 2, 4, 3, undefined]);
    assert.equal(selectionRosterId({ roster_id: " 7 " }), 7);
    assert.equal(selectionRosterId({ roster_id: 1.5 }), undefined);
    assert.equal(selectionRosterId({ roster_id: "x" }), undefined);
    assert.equal(selectionRosterId({ roster_id: null }), undefined);
  });

  it("name the player from the database, then the pick's metadata, then the ID", () => {
    const [mahomes, cmc, dropped, def, bare] = builtPicks;
    assert.equal(selectionName(mahomes, { first_name: "Pat", last_name: "Mahomes II", position: "QB" }), "Pat Mahomes II");
    assert.equal(selectionName(cmc, undefined), "Christian McCaffrey");
    assert.equal(selectionName(dropped, {}), "Dropped Rookie"); // an empty database entry falls through
    assert.equal(selectionName(def, undefined), "Kansas City Chiefs Defense");
    assert.equal(selectionName(bare, undefined), "9998");
    assert.equal(selectionName({}, undefined), "Unknown player");
    assert.equal(selectionName(recordedPicks[0], recordedPlayers[recordedPicks[0].player_id as string]), "Bijan Robinson");
  });

  it("read an auction price from a number or a numeric string, and only then", () => {
    assert.deepEqual(builtPicks.map(auctionPrice), [58, 61, 1, 2, undefined]);
    assert.equal(auctionPrice({ metadata: { amount: 12.5 } }), 12.5);
    assert.equal(auctionPrice({ metadata: { amount: Number.NaN } }), undefined);
    assert.equal(auctionPrice({ metadata: { amount: "$5" } }), undefined);
    assert.equal(recordedPicks.map(auctionPrice).filter((a) => a !== undefined).length, 0); // a snake draft
  });
});

describe("future picks", () => {
  const rosters = [1, 2, 3, 4];
  const dynasty: League = { ...builtLeague, settings: { ...builtLeague.settings, type: 2, draft_rounds: 2 } };

  it("the test league is dynasty with three future rounds, and lists them for every team", () => {
    assert.equal(isDynasty(recordedLeague), true);
    assert.equal(isDynasty(builtLeague), false);
    const ids = Array.from({ length: 10 }, (_, i) => i + 1);
    const h = futurePicks(recordedLeague, ids, [], true);
    assert.equal(h.length, FUTURE_SEASONS * 3 * 10);
    assert.deepEqual([...new Set(h.map((x) => x.season))], [2028, 2029, 2030]);
    assert.ok(h.every((x) => x.owner === x.original));
    assert.deepEqual(teamPicks(h, 4).owned.length, 9);
    assert.deepEqual(teamPicks(h, 4).tradedAway, []);
  });

  it("includes the league's own season while its draft hasn't started", () => {
    const h = futurePicks(dynasty, rosters, [], false);
    assert.deepEqual([...new Set(h.map((x) => x.season))], [2026, 2027, 2028, 2029]);
  });

  it("gives traded picks to their new owner, keeps later seasons, and drops seasons already drafted", () => {
    const h = futurePicks(dynasty, rosters, traded, true);
    const t2 = teamPicks(h, 2);
    // Team 2 owns its own picks, team 3's 2027 first, its own 2027 second (traded back), and has traded its 2031 first.
    assert.deepEqual(t2.owned.filter((x) => x.original !== 2).map((x) => [x.season, x.round, x.original]), [[2027, 1, 3]]);
    assert.ok(t2.owned.some((x) => x.season === 2027 && x.round === 2 && x.original === 2));
    assert.deepEqual(t2.tradedAway.map((x) => [x.season, x.round, x.owner]), [[2031, 1, 3]]);
    assert.deepEqual(teamPicks(h, 1).tradedAway.map((x) => [x.season, x.round, x.owner]), [[2028, 2, 4]]);
    assert.ok(!h.some((x) => x.season <= 2026)); // the 2025 entry, and 2026 once its draft has started
    assert.equal(h[h.length - 1].season, 2031);
    // Sorted by season, round, then original team.
    const keys = h.map((x) => x.season * 10000 + x.round * 100 + x.original);
    assert.deepEqual(keys, [...keys].sort((a, b) => a - b));
  });

  it("lists only picks another team owns in a league that isn't dynasty, or has no future rounds", () => {
    const want = [[2027, 1, 3, 2], [2028, 2, 1, 4], [2031, 1, 2, 3]];
    const row = (x: { season: number; round: number; original: number; owner: number }) => [x.season, x.round, x.original, x.owner];
    assert.deepEqual(futurePicks(builtLeague, rosters, traded, true).map(row), want);
    const noRounds: League = { ...dynasty, settings: { ...dynasty.settings, draft_rounds: null } };
    assert.deepEqual(futurePicks(noRounds, rosters, traded, true).map(row), want);
    assert.deepEqual(teamPicks(futurePicks(builtLeague, rosters, [], true), 1), { owned: [], tradedAway: [] });
  });

  it("skips malformed traded entries and a league without a season", () => {
    const bad: DraftPick[] = [
      { season: "next", round: 1, roster_id: 1, owner_id: 2 }, { season: "2027", round: 0, roster_id: 1, owner_id: 2 },
      { season: "2027", round: 1, owner_id: 2 }, { season: "2027", round: 1, roster_id: 1 }, { season: "2027", round: 1.5, roster_id: 1, owner_id: 2 },
    ];
    assert.deepEqual(futurePicks(builtLeague, rosters, bad, true), []);
    assert.deepEqual(futurePicks({ ...dynasty, season: undefined }, rosters, traded, true), []);
  });
});
