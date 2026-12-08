import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { fixture } from "../helpers";
import { cell, leagueModel, seasonProperty, type Links } from "../../src/sync/render/common";
import { renderLeague, STANDINGS_NOTE } from "../../src/sync/render/league";
import { displayName, renderTeam } from "../../src/sync/render/team";
import { renderPlayer } from "../../src/sync/render/player";
import type { League, LeagueUser, Player, Roster } from "../../src/sleeper/types";

/** Links that show what they point at, so the expected text is easy to read. */
const links: Links = {
  prop: (to, d) => `P[${to.type}:${to.id}|${d}]`,
  body: (to, d) => `B[${to.type}:${to.id}|${d}]`,
};
const B = "1200000000000000001";
const league = fixture<League>("built/league.json");
const users = fixture<LeagueUser[]>("built/users.json");
const rosters = fixture<Roster[]>("built/rosters.json");
const players = fixture<Record<string, Player>>("recorded/players.json");
const model = leagueModel(B, league, users, rosters, "1200000000000000104");

describe("leagueModel", () => {
  it("orders teams by standings and finds the user's team through co-owners", () => {
    assert.deepEqual(model.teams.map((t) => [t.standing.rank, t.ref.id, t.name, t.manager]), [
      [1, `${B}:2`, "bravo_mgr", "bravo_mgr"],
      [2, `${B}:1`, "Gridiron | Gang [#1]", "alpha_mgr"],
      [3, `${B}:3`, "Team 3", "(none)"],
      [4, `${B}:4`, "delta_mgr", "delta_mgr"],
    ]);
    assert.equal(model.myTeam?.rosterId, 4);
    assert.equal(model.name, "Built Test League");
    assert.equal(model.season, "2026");
  });

  it("leaves out rosters without an ID, and names a nameless league", () => {
    const m = leagueModel("9", {}, [], [{ owner_id: "x" }, { roster_id: 1 }], "");
    assert.deepEqual(m.teams.map((t) => t.rosterId), [1]);
    assert.equal(m.name, "League 9");
    assert.equal(m.season, "");
    assert.equal(m.myTeam, undefined);
  });
});

describe("renderLeague", () => {
  it("writes settings and a standings table linking every team", () => {
    const r = renderLeague(model, links);
    assert.deepEqual(r.properties, {
      sleeper_type: "league", sleeper_id: B, league_name: "Built Test League", sleeper_season: 2026, scoring: "half_ppr",
      roster_slots: "QB 1, RB 1, WR 1, TE 1, FLEX 1, BN 2, IR 1", sleeper_teams: 4, my_team: `P[team:${B}:4|delta_mgr]`,
    });
    assert.equal(r.body, [
      "**Built Test League** · 2026 season · Half PPR · 4 teams",
      "Roster slots: QB 1, RB 1, WR 1, TE 1, FLEX 1, BN 2, IR 1",
      `Your team: B[team:${B}:4|delta_mgr]`,
      "",
      "### Standings",
      "",
      "| Rank | Team | Manager | Record | Points for | Points against |",
      "| ---: | --- | --- | --- | ---: | ---: |",
      `| 1 | B[team:${B}:2\\|bravo_mgr] | bravo_mgr | 8-4-0 | 1600.25 | 1500.00 |`,
      `| 2 | B[team:${B}:1\\|Gridiron \\| Gang [#1]] | alpha_mgr | 8-4-0 | 1500.50 | 1400.25 |`,
      `| 3 | B[team:${B}:3\\|Team 3] | (none) | 6-5-1 | 1300.00 | 0.00 |`,
      `| 4 | B[team:${B}:4\\|delta_mgr] | delta_mgr | 6-5-1 | 1300.00 | 1350.05 |`,
      "",
      STANDINGS_NOTE,
    ].join("\n"));
  });

  it("handles a league with no teams, no settings and no team of the user's", () => {
    const r = renderLeague(leagueModel("9", { name: "Empty", scoring_settings: { rec: 1 } }, [], [{ roster_id: 1 }], ""), links);
    assert.equal(r.properties.my_team, null);
    assert.equal(r.properties.roster_slots, null);
    assert.equal(r.properties.sleeper_season, null);
    assert.match(r.body, /^\*\*Empty\*\* · PPR · 1 team\n\n### Standings/);
    const none = renderLeague(leagueModel("9", { name: "None", scoring_settings: { rec: 2 } }, [], [], ""), links);
    assert.match(none.body, /^\*\*None\*\* · Custom scoring · 0 teams\n\n### Standings\n\nNo teams yet\.$/);
    assert.match(renderLeague(leagueModel("9", { name: "S" }, [], [], ""), links).body, /Standard scoring/);
  });
});

describe("renderTeam", () => {
  it("writes the record, points and the roster in four sections", () => {
    const t = model.teams.find((x) => x.rosterId === 1)!;
    const r = renderTeam(model, t, players, links);
    assert.deepEqual(r.properties, {
      sleeper_type: "team", sleeper_id: `${B}:1`, sleeper_league: `P[league:${B}|Built Test League]`, sleeper_season: 2026,
      team_name: "Gridiron | Gang [#1]", manager: "alpha_mgr", wins: 8, losses: 4, ties: 0, points_for: 1500.5, points_against: 1400.25, sleeper_rank: 2,
    });
    const name = (id: string) => displayName(id, players);
    assert.equal(r.body, [
      `**Gridiron | Gang [#1]** · B[league:${B}|Built Test League] · 2026 season`,
      "Manager: alpha_mgr",
      "Record 8-4-0 · rank 2 of 4 · 1500.50 points for, 1400.25 against",
      "",
      "### Starters",
      "",
      `- QB: B[player:4046|${name("4046")}]`,
      `- RB: B[player:6794|${name("6794")}]`,
      `- WR: B[player:8132|${name("8132")}]`,
      `- TE: B[player:5012|${name("5012")}]`,
      "- FLEX: (empty)",
      "",
      "### Bench",
      "",
      "- B[player:4017|Player 4017]",
      "",
      "### Reserve",
      "",
      "- B[player:1234|Player 1234]",
      "",
      "### Taxi",
      "",
      `- B[player:9509|${name("9509")}] (${players["9509"].position})`,
    ].join("\n"));
  });

  it("says when a team has no starters or bench, and labels starters beyond the slots", () => {
    const empty = renderTeam(model, model.teams.find((x) => x.rosterId === 4)!, players, links);
    assert.match(empty.body, /### Starters\n\nNone set\.\n\n### Bench\n\nNone\.$/);
    const m = leagueModel("9", { name: "L" }, [], [{ roster_id: 1, starters: ["4046"], players: ["4046"] }], "");
    assert.match(renderTeam(m, m.teams[0], players, links).body, /- Starter: B\[player:4046\|/);
    assert.doesNotMatch(renderTeam(m, m.teams[0], players, links).body, /season/);
  });
});

describe("renderPlayer", () => {
  const rostering = [
    { team: { type: "team" as const, id: "1:1" }, teamName: "Alpha", league: { type: "league" as const, id: "1" }, leagueName: "One" },
    { team: { type: "team" as const, id: "1:2" }, teamName: "Beta", league: { type: "league" as const, id: "1" }, leagueName: "One" },
    { team: { type: "team" as const, id: "2:5" }, teamName: "Gamma", league: { type: "league" as const, id: "2" }, leagueName: "Two" },
  ];

  it("lists every team that rosters the player, and each league once", () => {
    const r = renderPlayer("4046", { first_name: "Patrick", last_name: "Mahomes", position: "QB", team: "KC", injury_status: null }, rostering, links);
    assert.deepEqual(r.properties, {
      sleeper_type: "player", sleeper_id: "4046", position: "QB", nfl_team: "KC", injury_status: null,
      rostered_by: ["P[team:1:1|Alpha]", "P[team:1:2|Beta]", "P[team:2:5|Gamma]"],
      sleeper_leagues: ["P[league:1|One]", "P[league:2|Two]"],
    });
    assert.equal(r.body, "**QB, Kansas City Chiefs.** No injury reported.\nRostered by B[team:1:1|Alpha] in B[league:1|One]; B[team:1:2|Beta] in B[league:1|One]; B[team:2:5|Gamma] in B[league:2|Two].");
  });

  it("shows a free agent with an injury, and a player no tracked team rosters", () => {
    const r = renderPlayer("9", { position: "WR", team: null, injury_status: "Questionable" }, [], links);
    assert.deepEqual([r.properties.nfl_team, r.properties.injury_status, r.properties.rostered_by, r.properties.sleeper_leagues], [null, "Questionable", [], []]);
    assert.equal(r.body, "**WR, Free agent.** Questionable.\nNot rostered in a tracked league.");
  });

  it("leaves out a missing position", () => {
    const r = renderPlayer("9", { team: "XYZ", injury_status: "IR." }, [], links);
    assert.equal(r.properties.position, null);
    assert.match(r.body, /^\*\*XYZ\.\*\* IR\.\n/);
  });
});

describe("helpers", () => {
  it("formats seasons, table cells and unknown players", () => {
    assert.equal(seasonProperty("2026"), 2026);
    assert.equal(seasonProperty(""), null);
    assert.equal(seasonProperty("next"), null);
    assert.equal(cell("a|b"), "a\\|b");
    assert.equal(displayName("nope", players), "Player nope");
    assert.equal(displayName("toString", players), "Player toString");
    assert.equal(displayName("4046", { "4046": {} }), "Player 4046");
  });
});
