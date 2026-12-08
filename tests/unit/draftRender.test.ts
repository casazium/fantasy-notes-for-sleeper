import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { fixture } from "../helpers";
import { leagueModel, type Links, type TeamModel } from "../../src/sync/render/common";
import { draftDisplayName, draftPicksByPlayer, playerDraftLine, renderDraft } from "../../src/sync/render/draft";
import { renderPlayer } from "../../src/sync/render/player";
import { renderTeam } from "../../src/sync/render/team";
import { draftOrder, futurePicks, startedDrafts, type StartedDraft } from "../../src/sleeper/drafts";
import type { Draft, DraftPick, DraftSelection, League, LeagueUser, Player, Roster } from "../../src/sleeper/types";

const links: Links = {
  prop: (to, d) => `P[${to.type}:${to.id}|${d}]`,
  body: (to, d) => `B[${to.type}:${to.id}|${d}]`,
};
const B = "1200000000000000001";
const model = leagueModel(B, fixture<League>("built/league.json"), fixture<LeagueUser[]>("built/users.json"), fixture<Roster[]>("built/rosters.json"), "");
const players = fixture<Record<string, Player>>("recorded/players.json");
const auction = startedDrafts(fixture<Draft[]>("built/drafts.json"))[0];
const picks = draftOrder(fixture<DraftSelection[]>("built/picks.json"));
const draft = (d: Draft, noteName = "Draft"): StartedDraft => ({ id: d.draft_id ?? "d1", draft: d, noteName });

describe("draft note", () => {
  it("lists every pick of an auction in progress, by round, with prices", () => {
    const r = renderDraft(model, auction, picks, players, links);
    assert.deepEqual(r.properties, {
      sleeper_type: "draft", sleeper_id: "1200000000000000201", sleeper_league: `P[league:${B}|Built Test League]`, sleeper_season: 2026,
      draft_type: "auction", draft_status: "drafting", sleeper_rounds: 3, sleeper_count: 5,
    });
    assert.equal(r.body, [
      `**Draft** · B[league:${B}|Built Test League] · 2026 season`,
      "",
      "Auction draft, 4 teams, 3 rounds. In progress: 5 picks so far.",
      "",
      "### Round 1",
      "",
      "| Pick | Overall | Team | Player | Position | Price |",
      "| --- | --- | --- | --- | --- | --- |",
      `| 1.01 | 1 | B[team:${B}:1\\|Gridiron \\| Gang [#1]] | B[player:4046\\|Patrick Mahomes] (keeper) | QB | $58 |`,
      `| 1.02 | 2 | B[team:${B}:2\\|bravo_mgr] | B[player:4034\\|Christian McCaffrey] | RB | $61 |`,
      `| 1.03 | 3 | B[team:${B}:3\\|Team 3] | B[player:KC\\|Kansas City Chiefs Defense] | DEF | $2 |`,
      `| 1.04 | 4 | B[team:${B}:4\\|delta_mgr] | B[player:9999\\|Dropped Rookie] | WR | $1 |`,
      "",
      "### Round 2",
      "",
      "| Pick | Overall | Team | Player | Position | Price |",
      "| --- | --- | --- | --- | --- | --- |",
      "| 2.01 | 5 | Team ? | B[player:9998\\|9998] |  |  |",
    ].join("\n"));
  });

  it("says when no pick is made yet, and leaves out what the draft doesn't give", () => {
    const r = renderDraft({ ...model, season: "" }, draft({ draft_id: "d9", status: "drafting" }), [], {}, links);
    assert.equal(r.body, `**Draft** · B[league:${B}|Built Test League]\n\nDraft. In progress: 0 picks so far.\n\nNo picks yet.`);
    assert.deepEqual([r.properties.sleeper_season, r.properties.draft_type, r.properties.draft_status, r.properties.sleeper_rounds], [null, null, "drafting", null]);
  });

  it("names an unknown draft type as given, a team outside the league by its roster, and puts picks without a round last", () => {
    const d = draft({ draft_id: "d2", type: "3rr", status: "complete", season: "2027", settings: { rounds: 0, teams: 2 } }, "Draft 2");
    const list: DraftSelection[] = [
      { pick_no: 1, round: 1, roster_id: 9, player_id: "4046" },
      { pick_no: 2, roster_id: 2, metadata: { first_name: "No", last_name: "Round" } },
      { pick_no: 3, round: 2, roster_id: 1, player_id: "4034", metadata: { amount: "5", position: "RB" } },
    ];
    const r = renderDraft(model, d, list, {}, links);
    assert.match(r.body, /^\*\*Draft 2\*\* · .* · 2027 season\n\n3rr draft, 2 teams\. Complete\.\n/);
    assert.match(r.body, /\| 1\.01 \| 1 \| B\[team:.*:9\\\|Team 9\] \| B\[player:4046\\\|4046\] \|  \|  \|/);
    assert.match(r.body, /### Round 2[\s\S]*\| 2\.01 \| 3 \| .* \| RB \| \$5 \|\n\n### Other picks\n[\s\S]*\| 2 \| 2 \| .*\| No Round \|  \|  \|$/);
    assert.equal(r.properties.sleeper_season, 2027);
  });

  it("says one pick, not one picks", () => {
    assert.match(renderDraft(model, draft({ status: "drafting" }), picks.slice(0, 1), players, links).body, /In progress: 1 pick so far\./);
  });
});

describe("where a player was drafted", () => {
  it("groups a draft's picks by player, with the team, label, price and keeper flag", () => {
    const byPlayer = draftPicksByPlayer(model, auction, [...picks, { pick_no: 6, round: 2, player_id: " " }]);
    assert.deepEqual([...byPlayer.keys()], ["4046", "4034", "KC", "9999", "9998"]);
    const [mahomes] = byPlayer.get("4046") ?? [];
    assert.deepEqual(mahomes, {
      draft: { type: "draft", id: "1200000000000000201" }, draftName: "Built Test League 2026 Draft", season: 2026, leagueName: "Built Test League",
      pickNo: 1, label: "1.01", team: { type: "team", id: `${B}:1` }, teamName: "Gridiron | Gang [#1]", price: 58, keeper: true,
    });
    assert.equal(playerDraftLine(mahomes, links), `Drafted for $58 by B[team:${B}:1|Gridiron | Gang [#1]] in B[draft:1200000000000000201|Built Test League 2026 Draft] as a keeper.`);
    const [unknownTeam] = byPlayer.get("9998") ?? [];
    assert.equal(playerDraftLine({ ...unknownTeam, price: undefined }, links), "Drafted 2.01 (5 overall) by Team ? in B[draft:1200000000000000201|Built Test League 2026 Draft].");
  });

  it("names a draft without a season by the league and note name, and a draft of a seasonless league as season 0", () => {
    const m = { ...model, season: "" };
    assert.equal(draftDisplayName(m, draft({}, "Draft 3")), "Built Test League Draft 3");
    assert.equal(draftPicksByPlayer(m, draft({}), [{ pick_no: 1, player_id: "1" }]).get("1")?.[0].season, 0);
  });

  it("adds a line per pick to the player note, after where they're rostered", () => {
    const [pick] = draftPicksByPlayer(model, auction, picks).get("4046") ?? [];
    const r = renderPlayer("4046", players["4046"], [], links, [pick, { ...pick, price: undefined, keeper: false }]);
    assert.equal(r.body.split("\n").slice(1).join("\n"), [
      "Not rostered in a tracked league.",
      `Drafted for $58 by B[team:${B}:1|Gridiron | Gang [#1]] in B[draft:1200000000000000201|Built Test League 2026 Draft] as a keeper.`,
      `Drafted 1.01 (1 overall) by B[team:${B}:1|Gridiron | Gang [#1]] in B[draft:1200000000000000201|Built Test League 2026 Draft].`,
    ].join("\n"));
  });
});

describe("future picks on team notes (0.2)", () => {
  const traded = fixture<DraftPick[]>("built/traded-picks.json");
  const dynasty: League = { ...fixture<League>("built/league.json"), settings: { type: 2, draft_rounds: 2 } };
  const holdings = futurePicks(dynasty, [1, 2, 3, 4], traded, true);
  const team = (r: number) => model.teams.find((t) => t.rosterId === r) as TeamModel;
  const section = (body: string) => body.slice(body.indexOf("### Draft picks"));

  it("lists the rounds a team owns by season, naming the original team of a traded pick", () => {
    assert.equal(section(renderTeam(model, team(2), players, links, holdings).body), [
      "### Draft picks",
      "",
      "- 2027: round 1, round 1 (B[team:1200000000000000001:3|Team 3]'s pick), round 2",
      "- 2028: round 1, round 2",
      "- 2029: round 1, round 2",
      "",
      "Traded away: 2031 round 1 to B[team:1200000000000000001:3|Team 3].",
    ].join("\n"));
  });

  it("shows a traded pick as traded away on the original team's note, with only an apostrophe after an s", () => {
    const named = { ...model, teams: model.teams.map((t) => (t.rosterId === 1 ? { ...t, name: "Hail Mary Heroes" } : t)) };
    const body = renderTeam(named, team(4), players, links, holdings).body;
    assert.match(body, /- 2028: round 1, round 2 \(B\[team:1200000000000000001:1\|Hail Mary Heroes\]' pick\), round 2\n/);
    assert.match(renderTeam(named, team(1), players, links, holdings).body, /\nTraded away: 2028 round 2 to B\[team:1200000000000000001:4\|delta_mgr\]\.$/);
  });

  it("says None when a team has traded all its picks, and names a team outside the league by its roster", () => {
    const all = futurePicks(fixture<League>("built/league.json"), [1, 2], [{ season: "2027", round: 1, roster_id: 1, owner_id: 9 }], true);
    assert.equal(section(renderTeam(model, team(1), players, links, all).body), "### Draft picks\n\nNone.\n\nTraded away: 2027 round 1 to B[team:1200000000000000001:9|Team 9].");
  });

  it("has no Draft picks section when the team has no future picks, in a league that isn't dynasty", () => {
    const none = futurePicks(fixture<League>("built/league.json"), [1, 2, 3, 4], [], true);
    assert.doesNotMatch(renderTeam(model, team(1), players, links, none).body, /Draft picks/);
    assert.doesNotMatch(renderTeam(model, team(1), players, links).body, /Draft picks/);
  });
});
