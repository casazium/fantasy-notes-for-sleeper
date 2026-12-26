/**
 * Checks against the real Sleeper API. Run with `npm run test:live`; `npm test` never runs this file.
 * They catch API changes that the fixtures in tests/fixtures can't: every field PROPOSAL.md uses that
 * isn't marked * must be present. Undocumented (*) fields are only logged.
 *
 * The account to test against comes from SLEEPER_TEST_USERNAME and SLEEPER_TEST_LEAGUE_ID. Without
 * them the checks are skipped with a message.
 */
import "./helpers";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { __setRequestHandler } from "obsidian";
import { SleeperClient } from "../src/sleeper/client";
import { myRoster, pairings, rosterSlots, scoringType, standings, teamName } from "../src/sleeper/derive";
import { lastWeek, leagueStatus, pickerSeasons, weeksToSync } from "../src/sleeper/seasons";
import { draftOrder, draftTeams, futurePicks, isDynasty, pickLabel, seasonDraftStarted, startedDrafts } from "../src/sleeper/drafts";
import { checkUsername, loadPickerSeasons, lookupLeague } from "../src/sleeper/account";
import { fetchLeagues, runSync } from "../src/sync/syncEngine";
import { PlayerCache } from "../src/sleeper/playerCache";
import { FakeVault } from "./fake-vault";

const username = process.env.SLEEPER_TEST_USERNAME;
const leagueId = process.env.SLEEPER_TEST_LEAGUE_ID;
const skip = !username || !leagueId ? "set SLEEPER_TEST_USERNAME and SLEEPER_TEST_LEAGUE_ID to run the live checks" : false;

/** Fails unless every key is present on the object (a null value counts as present). */
function hasFields(what: string, o: unknown, keys: string[]) {
  assert.ok(o && typeof o === "object", `${what}: not an object`);
  const missing = keys.filter((k) => {
    const [head, ...rest] = k.split(".");
    let v: unknown = o;
    for (const part of [head, ...rest]) {
      if (!v || typeof v !== "object" || !(part in v)) return true;
      v = (v as Record<string, unknown>)[part];
    }
    return false;
  });
  assert.deepEqual(missing, [], `${what} lacks ${missing.join(", ")}`);
}

/** Logs which undocumented (*) fields are present, without failing. */
function logOptional(what: string, o: object, keys: string[]) {
  console.log(`   ${what} *:`, keys.map((k) => `${k}=${k in o ? "yes" : "missing"}`).join(" "));
}

describe("live Sleeper API", { timeout: 180_000, skip }, () => {
  __setRequestHandler(null);
  const c = new SleeperClient();

  it("state, user and leagues list have the documented fields", async () => {
    const state = await c.getState();
    console.log("— state:", JSON.stringify(state));
    hasFields("state/nfl", state, ["season", "league_season", "week", "season_type"]);

    const user = await c.getUser(username as string);
    hasFields("user", user, ["user_id", "display_name"]);

    let listed = 0;
    for (const season of pickerSeasons(state ?? {})) {
      const leagues = await c.getUserLeagues(user?.user_id as string, season);
      console.log(`   leagues in ${season}:`, leagues.length);
      for (const l of leagues) hasFields(`leagues list ${season}`, l, ["league_id", "name", "season", "previous_league_id"]);
      listed += leagues.length;
    }
    assert.ok(listed > 0, "the test user has no leagues in the picker's seasons");
  });

  it("the test league's settings, rosters, users, matchups and transactions have the documented fields", async () => {
    const id = leagueId as string;
    const [league, rosters, users, matchups, transactions, state, user] = await Promise.all([
      c.getLeague(id), c.getRosters(id), c.getLeagueUsers(id), c.getMatchups(id, 1), c.getTransactions(id, 1), c.getState(), c.getUser(username as string),
    ]);
    assert.ok(league, "test league not found");
    hasFields("league", league, ["name", "season", "sport", "roster_positions", "scoring_settings.rec", "previous_league_id"]);
    logOptional("league.settings", league.settings ?? {}, ["playoff_week_start", "playoff_teams"]);

    assert.ok(rosters.length > 0, "no rosters");
    for (const r of rosters) {
      hasFields(`roster ${r.roster_id}`, r, ["roster_id", "owner_id", "players", "starters", "reserve",
        "settings.wins", "settings.losses", "settings.ties", "settings.fpts", "settings.fpts_decimal"]);
    }
    logOptional("roster", rosters[0], ["co_owners", "taxi"]);
    logOptional("roster.settings", rosters[0].settings ?? {}, ["fpts_against", "fpts_against_decimal"]);

    assert.ok(users.length > 0, "no users");
    for (const u of users) hasFields("league user", u, ["user_id", "display_name", "metadata"]);
    logOptional("user.metadata", users[0].metadata ?? {}, ["team_name"]);

    console.log("   matchups in week 1:", matchups.length);
    for (const m of matchups) hasFields("matchup", m, ["roster_id", "matchup_id", "points", "starters"]);

    console.log("   transactions in week 1:", transactions.length);
    for (const t of transactions) {
      hasFields("transaction", t, ["type", "status", "created", "roster_ids", "adds", "drops", "draft_picks", "waiver_budget"]);
      if (t.type === "waiver") hasFields("waiver claim", t, ["settings.waiver_bid"]);
    }

    // The derivations run on the live data without surprises.
    const table = standings(rosters);
    assert.deepEqual(table.map((s) => s.rank), rosters.map((_, i) => i + 1));
    console.log("   status:", leagueStatus(league.season, state ?? {}), "last week:", lastWeek(league.settings),
      "weeks:", weeksToSync(league.season, state ?? {}, league.settings).length, "scoring:", scoringType(league.scoring_settings?.rec),
      "slots:", rosterSlots(league.roster_positions), "games in week 1:", pairings(matchups).games.length,
      "my team:", (() => { const r = myRoster(rosters, user?.user_id); return r ? teamName(r, users) : "(none)"; })());
  });

  it("milestone 6: the last week, state.week, and which rounds and types transactions use", async () => {
    // Records what PROPOSAL.md asks milestone 6 to confirm. The output names no league or user.
    const state = await c.getState();
    console.log("   state: season", state?.season, "league_season", state?.league_season, "season_type", state?.season_type, "week", state?.week);
    const user = await c.getUser(username as string);
    const current = await c.getUserLeagues(user?.user_id as string, Number(state?.league_season));
    const ids = [...new Set([leagueId as string, ...current.map((l) => l.league_id as string)])];
    const types = new Map<string, number>();
    for (const [n, id] of ids.entries()) {
      const league = await c.getLeague(id);
      if (!league) continue;
      const last = lastWeek(league.settings);
      const weeks = [last, last + 1, 18, 19].filter((w, i, a) => a.indexOf(w) === i);
      const games = await Promise.all(weeks.map((w) => c.getMatchups(id, w)));
      const rounds = Array.from({ length: Math.min(last, 18) + 2 }, (_, i) => i);
      const txs = await Promise.all(rounds.map((r) => c.getTransactions(id, r)));
      const byRound = rounds.map((r, i) => `${r}:${txs[i].length}`).filter((x) => !x.endsWith(":0"));
      for (const t of txs.flat()) {
        types.set(t.type ?? "(none)", (types.get(t.type ?? "(none)") ?? 0) + 1);
        hasFields("transaction", t, ["type", "status", "created", "roster_ids"]);
        if (t.type === "waiver" && t.status === "complete") hasFields("waiver claim", t, ["settings.waiver_bid"]);
      }
      console.log(`   league ${n + 1}: season ${league.season}, status ${leagueStatus(league.season, state ?? {})}, last week ${last},`,
        "matchups in weeks", weeks.map((w, i) => `${w}:${games[i].length}`).join(" "), "· transactions by round", byRound.join(" ") || "(none)");
    }
    console.log("   transaction types seen:", Object.fromEntries(types));
  });

  it("0.2: drafts, picks and traded picks have the documented fields", async () => {
    // Also records what PROPOSAL.md's milestone D1 asks for. The output names no league or user.
    const id = leagueId as string;
    const [league, drafts, traded, rosters] = await Promise.all([c.getLeague(id), c.getDrafts(id), c.getTradedPicks(id), c.getRosters(id)]);
    assert.ok(league, "test league not found");
    logOptional("league.settings", league.settings ?? {}, ["type", "draft_rounds"]);
    console.log("   drafts:", drafts.map((d) => `${d.season} ${d.type} ${d.status}`).join(", ") || "(none)", "· traded picks:", traded.length);
    for (const d of drafts) hasFields("draft", d, ["draft_id", "season", "type", "status", "created", "settings.rounds", "settings.teams"]);
    for (const t of traded) hasFields("traded pick", t, ["season", "round", "roster_id", "owner_id", "previous_owner_id"]);
    for (const s of startedDrafts(drafts)) {
      const picks = draftOrder(await c.getDraftPicks(s.id));
      for (const p of picks) {
        hasFields(`pick ${p.pick_no}`, p, ["player_id", "roster_id", "round", "draft_slot", "pick_no", "is_keeper",
          "metadata.first_name", "metadata.last_name", "metadata.position"]);
      }
      const teams = draftTeams(s.draft, picks);
      const last = picks[picks.length - 1];
      console.log(`   ${s.noteName}: ${picks.length} picks, ${teams} teams, roster_id is a ${typeof picks[0]?.roster_id},`,
        "first", picks[0] ? pickLabel(picks[0].round, picks[0].pick_no as number, teams) : "-",
        "last", last ? pickLabel(last.round, last.pick_no as number, teams) : "-",
        "auction prices:", picks.filter((p) => p.metadata && "amount" in p.metadata).length);
    }
    const holdings = futurePicks(league, rosters.map((r) => r.roster_id as number), traded, seasonDraftStarted(drafts, league.season));
    console.log("   dynasty:", isDynasty(league), "future picks:", holdings.length, "seasons:", [...new Set(holdings.map((h) => h.season))].join(" "));

    // Every league the test user has in league_season: whether a renewed league lists its next draft before it starts.
    const state = await c.getState();
    const user = await c.getUser(username as string);
    const current = await c.getUserLeagues(user?.user_id as string, Number(state?.league_season));
    for (const [n, l] of current.entries()) {
      const ds = await c.getDrafts(l.league_id as string);
      console.log(`   league ${n + 1} (${l.season}, renewed: ${l.previous_league_id ? "yes" : "no"}): drafts`, ds.map((d) => `${d.season} ${d.status}`).join(", ") || "(none)");
    }
  });

  it("the player database has the fields for every rostered player", async () => {
    const rosters = await c.getRosters(leagueId as string);
    const players = await c.getPlayers();
    const ids = [...new Set(rosters.flatMap((r) => r.players ?? []))];
    console.log("   players in database:", Object.keys(players).length, "rostered:", ids.length);
    for (const id of ids) hasFields(`player ${id}`, players[id], ["first_name", "last_name", "position", "team", "injury_status"]);
  });

  it("an unknown user or league is null, not an error", async () => {
    assert.equal(await c.getUser("no-such-user-fnfs-0000"), null);
    assert.equal(await c.getLeague("1"), null);
  });
});

describe("settings, league picker and sync shell against the live API", { skip }, () => {
  __setRequestHandler(null);
  const c = new SleeperClient();

  it("Check resolves the username, and the picker lists three seasons", async () => {
    const r = await checkUsername(c, username as string);
    assert.ok("user" in r, "username not found");
    const picker = await loadPickerSeasons(c, r.user.userId);
    assert.deepEqual(picker.errors, []);
    assert.equal(picker.seasons.length, 3);
    // Sleeper leaves a league out of this list until its draft is done (PROPOSAL.md), so this is logged, not required.
    const listed = picker.seasons.find((s) => s.leagues.some((l) => l.id === leagueId));
    console.log("   picker seasons:", picker.seasons.map((s) => `${s.season}=${s.leagues.length}`).join(" "),
      "test league listed in:", listed?.season ?? "none");
  });

  it("the test league can be added by its ID and by its address", async () => {
    for (const text of [leagueId as string, `https://sleeper.com/leagues/${leagueId}/team`, `https://sleeper.com/beta/leagues/${leagueId}`]) {
      const r = await lookupLeague(c, text);
      assert.ok("league" in r && r.league.id === leagueId && r.league.name && /^\d{4}$/.test(r.league.season), `lookup failed for ${text}`);
    }
    const invite = await lookupLeague(c, "https://sleeper.com/i/AbCdEf123");
    assert.ok("error" in invite);
  });

  it("a sync of the test league fetches it without errors and writes nothing", async () => {
    const r = await fetchLeagues(c, [{ id: leagueId as string, name: "test league", season: "" }]);
    assert.deepEqual(r.errors, []);
    assert.equal(r.leagues.length, 1);
  });
});

describe("a whole sync of the test league into a fake vault", { skip }, () => {
  __setRequestHandler(null);

  it("writes the league, every team and every rostered player, and nothing the second time", async () => {
    const c = new SleeperClient();
    const user = await checkUsername(c, username as string);
    assert.ok("user" in user);
    const vault = new FakeVault();
    const players = new PlayerCache({ read: async () => null, write: async () => {} });
    const ctx = { client: c, app: vault.app(), players, folder: "Sleeper", userId: user.user.userId, leagues: [{ id: leagueId as string, name: "", season: "" }], waitMs: 0 };
    const first = await runSync(ctx);
    assert.deepEqual(first.errors, []);
    const types = [...vault.files.keys()].filter((p) => p.endsWith(".md")).map((p) => vault.frontmatter(p)?.sleeper_type);
    const count = (t: string) => types.filter((x) => x === t).length;
    console.log("   notes:", { league: count("league"), team: count("team"), player: count("player"), matchup: count("matchup"), transactions: count("transactions") }, "created:", first.created);
    assert.equal(count("league"), 1);
    assert.ok(count("team") > 0 && count("player") > 0);
    assert.equal(count("transactions"), 1);
    vault.writes = [];
    const second = await runSync(ctx);
    assert.deepEqual(vault.writes, []);
    // Matchup weeks before the previous one aren't fetched again, so they aren't counted.
    assert.equal(second.unchanged, first.created - Math.max(0, count("matchup") - 2));
  });
});
