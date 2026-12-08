import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { fixture } from "../helpers";
import { lastWeek, leagueStatus, pickerSeasons, seasonNumber, weeksToSync } from "../../src/sleeper/seasons";
import type { League, NflState } from "../../src/sleeper/types";

const state = (season: string, season_type: string, week = 13): NflState => ({ season, season_type, week, league_season: season });
const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

describe("league status", () => {
  it("follows the table in PROPOSAL.md", () => {
    assert.equal(leagueStatus("2027", state("2026", "regular")), "not_started"); // league season ahead
    assert.equal(leagueStatus("2026", state("2026", "pre")), "not_started");
    assert.equal(leagueStatus("2026", state("2026", "regular")), "in_season");
    assert.equal(leagueStatus("2026", state("2026", "post")), "in_season");
    assert.equal(leagueStatus("2025", state("2026", "regular")), "over");
    assert.equal(leagueStatus("2026", state("2026", "off")), "over");
  });

  it("is not started for an unknown season type or season", () => {
    assert.equal(leagueStatus("2026", state("2026", "something_new")), "not_started");
    assert.equal(leagueStatus(undefined, state("2026", "regular")), "not_started");
    assert.equal(leagueStatus("2026", {}), "not_started");
  });

  it("never uses the league's own status: the drafted 2027 test league is not started in 2026", () => {
    const league = fixture<League & { status: string }>("recorded/league.json");
    assert.equal(league.status, "in_season");
    assert.equal(leagueStatus(league.season, fixture("recorded/state.json")), "not_started");
  });
});

describe("last week", () => {
  it("is playoff start + ceil(log2(playoff teams)) - 1", () => {
    assert.equal(lastWeek({ playoff_week_start: 15, playoff_teams: 6 }), 17);
    assert.equal(lastWeek({ playoff_week_start: 15, playoff_teams: 4 }), 16);
    assert.equal(lastWeek({ playoff_week_start: 14, playoff_teams: 8 }), 16);
    assert.equal(lastWeek({ playoff_week_start: 15, playoff_teams: 2 }), 15);
  });

  it("is capped at 18", () => {
    assert.equal(lastWeek({ playoff_week_start: 17, playoff_teams: 8 }), 18);
  });

  it("is 17 when either setting is missing or unusable", () => {
    assert.equal(lastWeek(undefined), 17);
    assert.equal(lastWeek(null), 17);
    assert.equal(lastWeek({ playoff_teams: 6 }), 17);
    assert.equal(lastWeek({ playoff_week_start: 15, playoff_teams: null }), 17);
    assert.equal(lastWeek({ playoff_week_start: 0, playoff_teams: 6 }), 17);
    assert.equal(lastWeek({ playoff_week_start: 15, playoff_teams: 2.5 }), 17);
  });

  it("reads the recorded league's settings", () => {
    assert.equal(lastWeek(fixture<League>("recorded/league.json").settings), 17);
  });
});

describe("weeks to sync", () => {
  const settings = { playoff_week_start: 15, playoff_teams: 6 };
  it("is none before the season", () => {
    assert.deepEqual(weeksToSync("2027", state("2026", "regular"), settings), []);
    assert.deepEqual(weeksToSync("2026", state("2026", "pre", 0), settings), []);
  });

  it("is week 1 to the current week in season, capped at the last week", () => {
    assert.deepEqual(weeksToSync("2026", state("2026", "regular", 13), settings), range(13));
    assert.deepEqual(weeksToSync("2026", state("2026", "post", 19), settings), range(17));
    assert.deepEqual(weeksToSync("2026", { season: "2026", season_type: "regular" }, settings), []);
  });

  it("is every week once the season is over", () => {
    assert.deepEqual(weeksToSync("2025", state("2026", "regular"), settings), range(17));
    assert.deepEqual(weeksToSync("2026", state("2026", "off", 0), null), range(17));
  });
});

describe("seasons", () => {
  it("parses season strings", () => {
    assert.equal(seasonNumber("2026"), 2026);
    assert.equal(seasonNumber(" 2026 "), 2026);
    assert.equal(seasonNumber(2026), 2026);
    assert.ok(Number.isNaN(seasonNumber("26")));
    assert.ok(Number.isNaN(seasonNumber(2026.5)));
    assert.ok(Number.isNaN(seasonNumber(null)));
  });

  it("offers the picker the season before league_season, that season and the one after", () => {
    assert.deepEqual(pickerSeasons(fixture("recorded/state.json")), [2025, 2026, 2027]);
    assert.deepEqual(pickerSeasons({}), []);
  });
});
