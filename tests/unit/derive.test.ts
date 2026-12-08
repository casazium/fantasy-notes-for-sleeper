import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { fixture } from "../helpers";
import {
  INVALID_LEAGUE_MESSAGE, budgetTransfers, completedTransactions, draftPickLabel, easternDate, injuryText, managerName,
  myRoster, pairings, parseLeagueId, playerName, points, rosterSections, rosterSlots, rosteredPlayers, scoringType,
  standings, teamName, waiverBid, winPercentage,
} from "../../src/sleeper/derive";
import { NFL_TEAMS, nflTeamName } from "../../src/sleeper/nflTeams";
import type { League, LeagueUser, Matchup, Player, Roster, Transaction } from "../../src/sleeper/types";

const rosters = fixture<Roster[]>("built/rosters.json");
const users = fixture<LeagueUser[]>("built/users.json");
const recordedRosters = fixture<Roster[]>("recorded/rosters.json");
const recordedUsers = fixture<LeagueUser[]>("recorded/users.json");
const byId = (id: number) => rosters.find((r) => r.roster_id === id) as Roster;

describe("league ID from pasted text", () => {
  const id = "1100000000000000001";
  it("takes an ID of digits, trimmed", () => {
    assert.deepEqual(parseLeagueId(` ${id}\n`), { id });
  });

  it("takes the ID from a league address on sleeper.com or sleeper.app, with or without /beta", () => {
    for (const url of [
      `https://sleeper.com/leagues/${id}/matchup`,
      `https://sleeper.com/beta/leagues/${id}/team`,
      `https://sleeper.app/leagues/${id}`,
      `sleeper.com/leagues/${id}?tab=1`,
      `https://www.sleeper.com/leagues/${id}#x`,
      `HTTPS://Sleeper.com/leagues/${id}/`,
    ]) assert.deepEqual(parseLeagueId(url), { id }, url);
  });

  it("rejects invite links and anything else with the message to copy the league's address", () => {
    for (const text of ["", "https://sleeper.com/i/AbC123", "https://sleeper.com/leagues/abc", `https://example.com/leagues/${id}`,
      `https://sleeper.com/leagues/${id}abc`, "12 34", `https://notsleeper.com/leagues/${id}`]) {
      assert.deepEqual(parseLeagueId(text), { error: INVALID_LEAGUE_MESSAGE }, text);
    }
  });
});

describe("team and manager names", () => {
  it("uses the owner's team name, else their display name", () => {
    assert.equal(teamName(byId(1), users), "Gridiron | Gang [#1]"); // links clean these characters, not this rule
    assert.equal(teamName(byId(2), users), "bravo_mgr"); // blank team name
    assert.equal(teamName(byId(4), users), "delta_mgr"); // metadata without team_name
    assert.equal(managerName(byId(1), users), "alpha_mgr");
  });

  it("names a roster without an owner Team <roster_id> with manager (none)", () => {
    assert.equal(teamName(byId(3), users), "Team 3");
    assert.equal(managerName(byId(3), users), "(none)");
    assert.deepEqual(recordedRosters.slice(1).map((r) => teamName(r, recordedUsers)), range(2, 10).map((n) => `Team ${n}`));
  });

  it("handles an owner missing from the users list, and a user with no metadata", () => {
    const gone: Roster = { roster_id: 7, owner_id: "999" };
    assert.equal(teamName(gone, users), "Team 7");
    assert.equal(managerName(gone, users), "(none)");
    assert.equal(teamName({ roster_id: 8, owner_id: "1200000000000000104" }, users), "echo_mgr");
    assert.equal(teamName({}, []), "Team ?");
  });

  it("names the recorded league's one human team after its manager", () => {
    assert.equal(teamName(recordedRosters[0], recordedUsers), "test_manager");
  });
});

describe("the user's team", () => {
  it("is the roster they own or co-own", () => {
    assert.equal(myRoster(rosters, "1200000000000000101")?.roster_id, 1);
    assert.equal(myRoster(rosters, "1200000000000000104")?.roster_id, 4);
    assert.equal(myRoster(recordedRosters, "1100000000000000101")?.roster_id, 1);
  });

  it("is empty when they have none", () => {
    assert.equal(myRoster(rosters, "nobody"), undefined);
    assert.equal(myRoster(rosters, undefined), undefined);
  });
});

describe("points and standings", () => {
  it("adds the decimal part as hundredths, rounded to two decimals", () => {
    assert.equal(points(1500, 50), 1500.5);
    assert.equal(points(1350, 5), 1350.05);
    assert.equal(points(100, 33.333), 100.33);
    assert.equal(points(undefined, null), 0);
  });

  it("counts a tie as half a win, and 0 with no games", () => {
    assert.equal(winPercentage(6, 5, 1), 6.5 / 12);
    assert.equal(winPercentage(0, 0, 0), 0);
  });

  it("sorts by win percentage, then points for, then roster ID, with no shared ranks", () => {
    const s = standings(rosters);
    assert.deepEqual(s.map((x) => [x.roster.roster_id, x.rank]), [[2, 1], [1, 2], [3, 3], [4, 4]]);
    assert.deepEqual(s.map((x) => [x.wins, x.losses, x.ties, x.pointsFor, x.pointsAgainst]),
      [[8, 4, 0, 1600.25, 1500], [8, 4, 0, 1500.5, 1400.25], [6, 5, 1, 1300, 0], [6, 5, 1, 1300, 1350.05]]);
  });

  it("puts a better record ahead of more points, whatever the games played", () => {
    const s = standings([
      { roster_id: 1, settings: { wins: 9, losses: 1, fpts: 2000 } },
      { roster_id: 2, settings: { wins: 1, losses: 0, fpts: 100 } },
      { roster_id: 3 },
      {},
    ]);
    assert.deepEqual(s.map((x) => x.roster.roster_id), [2, 1, undefined, 3]);
  });

  it("orders a league with no games by roster ID, with points against missing", () => {
    const s = standings(recordedRosters);
    assert.deepEqual(s.map((x) => x.rank), range(1, 10));
    assert.deepEqual(s.map((x) => x.roster.roster_id), range(1, 10));
    assert.ok(s.every((x) => x.pointsFor === 0 && x.pointsAgainst === 0));
  });
});

describe("league settings", () => {
  it("names the scoring type from rec", () => {
    assert.equal(scoringType(1), "ppr");
    assert.equal(scoringType(0.5), "half_ppr");
    assert.equal(scoringType(0), "standard");
    assert.equal(scoringType(undefined), "standard");
    assert.equal(scoringType(null), "standard");
    assert.equal(scoringType(0.25), "custom");
    assert.equal(scoringType(fixture<League>("recorded/league.json").scoring_settings?.rec), "ppr");
    assert.equal(scoringType(fixture<League>("built/league.json").scoring_settings?.rec), "half_ppr");
  });

  it("counts roster slots in the order they first appear", () => {
    assert.equal(rosterSlots(fixture<League>("recorded/league.json").roster_positions), "QB 1, RB 2, WR 2, TE 1, FLEX 2, K 1, DEF 1, BN 10");
    assert.equal(rosterSlots(["RB", "QB", "RB"]), "RB 2, QB 1");
    assert.equal(rosterSlots(null), "");
  });
});

describe("players", () => {
  const players = fixture<Record<string, Player>>("recorded/players.json");
  it("names a player first name last name", () => {
    assert.equal(playerName({ first_name: "Patrick", last_name: "Mahomes", position: "QB" }), "Patrick Mahomes");
    assert.equal(playerName({ first_name: " Cher ", last_name: null }), "Cher");
    assert.equal(playerName({}), "");
  });

  it("names a team defense <first> <last> Defense", () => {
    assert.equal(playerName(players.NYG), "New York Giants Defense");
    assert.equal(playerName({ first_name: "Kansas City", last_name: "Chiefs", position: "DEF" }), "Kansas City Chiefs Defense");
    assert.equal(playerName({ position: "DEF" }), "");
  });

  it("names every rostered player in the recording", () => {
    for (const id of recordedRosters.flatMap((r) => r.players ?? [])) assert.ok(playerName(players[id]), id);
  });

  it("shows a missing injury status as No injury reported", () => {
    assert.equal(injuryText("Questionable"), "Questionable");
    assert.equal(injuryText(null), "No injury reported");
    assert.equal(injuryText(undefined), "No injury reported");
    assert.equal(injuryText(""), "No injury reported");
  });

  it("knows the 32 NFL teams, shows an unknown abbreviation as is and a missing one as Free agent", () => {
    assert.equal(Object.keys(NFL_TEAMS).length, 32);
    assert.equal(nflTeamName("KC"), "Kansas City Chiefs");
    assert.equal(nflTeamName("XYZ"), "XYZ");
    assert.equal(nflTeamName("toString"), "toString");
    assert.equal(nflTeamName(null), "Free agent");
    assert.equal(nflTeamName(""), "Free agent");
    for (const p of Object.values(players)) if (p.team) assert.notEqual(nflTeamName(p.team), p.team, p.team);
  });
});

describe("roster sections", () => {
  it("splits starters (with empty slots), bench, reserve and taxi", () => {
    assert.deepEqual(rosterSections(byId(1)), {
      starters: ["4046", "6794", "8132", "5012", null], bench: ["4017"], reserve: ["1234"], taxi: ["9509"],
    });
    assert.deepEqual(rosterSections(byId(2)), { starters: ["4034", "7564"], bench: [], reserve: [], taxi: [] });
    assert.deepEqual(rosterSections({}), { starters: [], bench: [], reserve: [], taxi: [] });
  });

  it("counts players in all four sections as rostered", () => {
    assert.deepEqual([...rosteredPlayers(byId(1))].sort(), ["1234", "4017", "4046", "5012", "6794", "8132", "9509"]);
    const r = recordedRosters[0];
    const s = rosterSections(r);
    assert.equal(s.starters.length, 10);
    assert.equal(s.bench.length, 13);
    assert.equal(rosteredPlayers(r).size, r.players?.length);
  });
});

describe("matchup pairings", () => {
  it("pairs rosters with the same matchup_id and lists the rest as No game", () => {
    assert.deepEqual(pairings(fixture<Matchup[]>("built/matchups-13.json")), {
      games: [
        { matchupId: 1, sides: [{ rosterId: 2, points: 98.1 }, { rosterId: 5, points: 87.66 }] },
        { matchupId: 2, sides: [{ rosterId: 1, points: 120.42 }, { rosterId: 3, points: 101 }] },
      ],
      noGame: [4],
    });
  });

  it("reads the recorded schedule's five games", () => {
    const p = pairings(fixture<Matchup[]>("recorded/matchups-1.json"));
    assert.equal(p.games.length, 5);
    assert.ok(p.games.every((g) => g.sides.length === 2));
    assert.deepEqual(p.noGame, []);
  });

  it("skips entries without a roster and treats missing points as 0", () => {
    assert.deepEqual(pairings([{ matchup_id: 1 }, { roster_id: 2, matchup_id: 1 }, { roster_id: 9 }, { roster_id: 3, matchup_id: null }]),
      { games: [{ matchupId: 1, sides: [{ rosterId: 2, points: 0 }] }], noGame: [3, 9] });
  });
});

describe("transactions", () => {
  const txs = fixture<Transaction[]>("built/transactions-3.json");
  it("keeps only completed ones", () => {
    assert.deepEqual(completedTransactions(txs).map((t) => t.type), ["trade", "waiver", "free_agent", "commissioner"]);
  });

  it("dates them in US Eastern time whatever the device's zone", () => {
    assert.equal(easternDate(txs[0].created), "2026-09-19"); // 03:30 UTC is still the evening before in New York (EDT)
    assert.equal(easternDate(txs[1].created), "2026-10-01");
    assert.equal(easternDate(txs[3].created), "2026-12-06"); // EST
    assert.equal(easternDate(Date.UTC(2026, 11, 7, 4, 59)), "2026-12-06");
    assert.equal(easternDate(Date.UTC(2026, 11, 7, 5, 0)), "2026-12-07");
    assert.equal(easternDate(undefined), "");
    assert.equal(easternDate(NaN), "");
  });

  it("reads FAAB from a waiver claim's bid and from budget traded between teams", () => {
    assert.equal(waiverBid(txs[1]), 22);
    assert.equal(waiverBid(txs[0]), undefined); // a trade has no bid
    assert.equal(waiverBid({ type: "waiver", settings: null }), undefined);
    assert.deepEqual(budgetTransfers(txs[0]), [{ sender: 1, receiver: 2, amount: 15 }]);
    assert.deepEqual(budgetTransfers(txs[1]), []);
    assert.deepEqual(budgetTransfers({ waiver_budget: [{ sender: 1 }] }), []);
    assert.deepEqual(budgetTransfers({}), []);
  });

  it("writes a draft pick as <season> round <n> (<original team>'s pick)", () => {
    const team = (id: number) => teamName(byId(id), users);
    assert.equal(draftPickLabel(txs[0].draft_picks?.[0] ?? {}, team), "2027 round 1 (Team 3's pick)");
    assert.equal(draftPickLabel({}, team), "? round ? (unknown team's pick)");
    assert.equal(draftPickLabel({ season: "2027", round: 2, roster_id: 1 }, () => "Hail Mary Heroes"), "2027 round 2 (Hail Mary Heroes' pick)");
    assert.equal(draftPickLabel({ season: "2027", round: 2, roster_id: 1 }, () => "THE BOSS"), "2027 round 2 (THE BOSS' pick)");
    // The original team can be shown as a link, with the possessive after it.
    assert.equal(draftPickLabel({ season: "2027", round: 2, roster_id: 1 }, () => "THE BOSS", (r, n) => `[[${r}|${n}]]`), "2027 round 2 ([[1|THE BOSS]]' pick)");
    assert.equal(draftPickLabel({ season: "2027", round: 2 }, () => "x", () => "never"), "2027 round 2 (unknown team's pick)");
  });
});

function range(from: number, to: number): number[] {
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
}
