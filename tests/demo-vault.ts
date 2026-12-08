/**
 * Writes the notes of a made-up league, synced by the real sync engine from made-up API responses,
 * into a folder, for the README and listing screenshots:
 *
 *   node --import ./tests/register.mjs tests/demo-vault.ts <folder>
 *
 * The league, teams and managers are invented; the players come from the recorded player list.
 * Nothing is fetched from Sleeper.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { FakeResponse } from "obsidian";
import { fixture, serve } from "./helpers";
import { FakeVault } from "./fake-vault";
import { SleeperClient } from "../src/sleeper/client";
import { PlayerCache } from "../src/sleeper/playerCache";
import { runSync } from "../src/sync/syncEngine";
import type { Player } from "../src/sleeper/types";

const out = process.argv[2];
if (!out) throw new Error("usage: demo-vault.ts <folder>");

const LEAGUE = "9900000000000000001";
const ME = "9900000000000000100";
const WEEK = 14;
const ok = (json: unknown): FakeResponse => ({ status: 200, json });

const teams = [
  ["gridiron_greg", "Hail Mary Heroes"], ["fantasy_fran", "Fran's Fumble Recovery"], ["dyno_dan", "The Waiver Wire Kings"],
  ["coach_kim", "Kim Possible"], ["ppr_pat", "Pat's Pigskin Pals"], ["sam_sleeper", "Sleeper Agents"],
  ["tight_end_tina", "Tina's Tight Ends"], ["blitz_ben", "Blitzkrieg Ben"], ["red_zone_ray", "Red Zone Rays"], ["mo_flex", "Flex Appeal"],
];
const users = teams.map(([display_name, team_name], i) => ({ user_id: i === 0 ? ME : `99000000000000001${String(i).padStart(2, "0")}`, display_name, metadata: { team_name } }));

// A little pseudo-random, the same every run.
let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

// Deal the recorded players out by position, best search rank first.
const players = fixture<Record<string, Player & { search_rank?: number }>>("recorded/players.json");
const byPos = (pos: string) => Object.entries(players).filter(([, p]) => p.position === pos).sort((a, b) => (a[1].search_rank ?? 9999) - (b[1].search_rank ?? 9999)).map(([id]) => id);
const pools: Record<string, string[]> = { QB: byPos("QB"), RB: byPos("RB"), WR: byPos("WR"), TE: byPos("TE"), K: byPos("K"), DEF: byPos("DEF") };
// A snake draft per position: team 1 picks first in odd rounds, last in even ones.
const dealt = users.map(() => ({} as Record<string, string[]>));
for (const [pos, n] of [["QB", 2], ["RB", 5], ["WR", 6], ["TE", 2], ["K", 1], ["DEF", 1]] as const) {
  for (let round = 0; round < n; round++) {
    const order = users.map((_, i) => i);
    if (round % 2 === 1) order.reverse();
    for (const t of order) (dealt[t][pos] ??= []).push(pools[pos].shift() as string);
  }
}
const rosters = users.map((u, i) => {
  const { QB: qb, RB: rb, WR: wr, TE: te, K: k, DEF: def } = dealt[i];
  const starters = [qb[0], rb[0], rb[1], wr[0], wr[1], te[0], wr[2], k[0], def[0]];
  const all = [...qb, ...rb, ...wr, ...te, ...k, ...def].filter(Boolean);
  const reserve = all.filter((id) => players[id].injury_status === "IR" && !starters.includes(id)).slice(0, 1);
  return { roster_id: i + 1, owner_id: u.user_id, players: all, starters: starters.map((s) => s ?? "0"), reserve, taxi: [] as string[],
    settings: { wins: 0, losses: 0, ties: 0, fpts: 0, fpts_decimal: 0, fpts_against: 0, fpts_against_decimal: 0 } };
});

// A round-robin schedule; weeks before WEEK are scored, WEEK is scheduled at 0 points.
const matchups: Record<number, unknown[]> = {};
const order = rosters.map((r) => r.roster_id);
for (let w = 1; w <= 17; w++) {
  const week: { roster_id: number; matchup_id: number; points: number; starters: string[] }[] = [];
  for (let g = 0; g < 5; g++) {
    for (const rid of [order[g], order[9 - g]]) {
      week.push({ roster_id: rid, matchup_id: g + 1, points: w < WEEK ? Math.round((85 + rand() * 70) * 100) / 100 : 0, starters: rosters[rid - 1].starters });
    }
  }
  matchups[w] = week;
  if (w < WEEK) {
    for (let g = 0; g < 5; g++) {
      const [a, b] = [week[g * 2], week[g * 2 + 1]];
      const ra = rosters[a.roster_id - 1].settings, rb = rosters[b.roster_id - 1].settings;
      if (a.points > b.points) { ra.wins++; rb.losses++; } else { rb.wins++; ra.losses++; }
      ra.fpts += a.points; ra.fpts_against += b.points; rb.fpts += b.points; rb.fpts_against += a.points;
    }
  }
  order.splice(1, 0, order.pop() as number);
}
for (const r of rosters) {
  const s = r.settings;
  const split = (x: number) => [Math.floor(x), Math.round((x - Math.floor(x)) * 100)];
  [s.fpts, s.fpts_decimal] = split(s.fpts);
  [s.fpts_against, s.fpts_against_decimal] = split(s.fpts_against);
}

// A few transactions, in Sleeper's shape.
const day = (m: number, d: number) => Date.UTC(2026, m - 1, d, 17);
const free = () => pools.WR.shift() as string;
const tx = (week: number, t: Record<string, unknown>) => ({ status: "complete", leg: week, draft_picks: [], waiver_budget: [], settings: null, ...t });
const transactions: Record<number, unknown[]> = {
  3: [tx(3, { type: "waiver", created: day(9, 23), roster_ids: [1], adds: { [free()]: 1 }, drops: { [rosters[0].players[14]]: 1 }, settings: { waiver_bid: 14 } })],
  6: [tx(6, { type: "trade", created: day(10, 14), roster_ids: [1, 4], adds: { [rosters[3].players[4]]: 1, [rosters[0].players[5]]: 4 }, drops: { [rosters[3].players[4]]: 4, [rosters[0].players[5]]: 1 },
    draft_picks: [{ season: "2027", round: 2, roster_id: 1, previous_owner_id: 1, owner_id: 4 }], waiver_budget: [{ sender: 4, receiver: 1, amount: 10 }] })],
  9: [tx(9, { type: "free_agent", created: day(11, 4), roster_ids: [7], adds: { [free()]: 7 } }),
    tx(9, { type: "waiver", created: day(11, 4), roster_ids: [3], adds: { [free()]: 3 }, drops: { [rosters[2].players[12]]: 3 }, settings: { waiver_bid: 31 } })],
  12: [tx(12, { type: "trade", created: day(11, 27), roster_ids: [2, 9], adds: { [rosters[8].players[1]]: 2, [rosters[1].players[6]]: 9, [rosters[1].players[11]]: 9 },
    drops: { [rosters[8].players[1]]: 9, [rosters[1].players[6]]: 2, [rosters[1].players[11]]: 2 } })],
};
// The rosters as they are after those moves (only bench players move).
for (const t of Object.values(transactions).flat() as { drops?: Record<string, number> | null; adds?: Record<string, number> | null }[]) {
  for (const [id, rid] of Object.entries(t.drops ?? {})) {
    const r = rosters[rid - 1];
    r.players = r.players.filter((p) => p !== id);
    r.reserve = r.reserve.filter((p) => p !== id);
  }
  for (const [id, rid] of Object.entries(t.adds ?? {})) rosters[rid - 1].players.push(id);
}

const routes: Record<string, FakeResponse> = {
  "/state/nfl": ok({ season: "2026", league_season: "2026", season_type: "regular", week: WEEK }),
  [`/league/${LEAGUE}`]: ok({ league_id: LEAGUE, name: "Sunday Scaries League", season: "2026", scoring_settings: { rec: 1 },
    roster_positions: ["QB", "RB", "RB", "WR", "WR", "TE", "FLEX", "K", "DEF", "BN", "BN", "BN", "BN", "BN", "BN", "IR"],
    settings: { playoff_week_start: 15, playoff_teams: 6 } }),
  [`/league/${LEAGUE}/users`]: ok(users),
  [`/league/${LEAGUE}/rosters`]: ok(rosters),
  "/players/nfl": ok(players),
  // A draft note for the demo league arrives with the 0.2 screenshots.
  [`/league/${LEAGUE}/drafts`]: ok([]),
  [`/league/${LEAGUE}/traded_picks`]: ok([]),
};
for (let w = 1; w <= 18; w++) {
  routes[`/league/${LEAGUE}/matchups/${w}`] = ok(matchups[w] ?? []);
  routes[`/league/${LEAGUE}/transactions/${w}`] = ok(transactions[w] ?? []);
}
serve(routes);

const vault = new FakeVault();
const result = await runSync({
  client: new SleeperClient({ retries: 0, sleep: async () => {} }),
  app: vault.app(),
  players: new PlayerCache({ read: async () => null, write: async () => {} }),
  folder: "Sleeper",
  userId: ME,
  leagues: [{ id: LEAGUE, name: "Sunday Scaries League", season: "2026" }],
  waitMs: 0,
});
if (result.errors.length > 0) throw new Error(result.errors.join("\n"));
for (const path of vault.files.keys()) {
  mkdirSync(dirname(join(out, path)), { recursive: true });
  writeFileSync(join(out, path), vault.text(path));
}
console.log(`wrote ${vault.files.size} files to ${out}: ${result.created} notes`);
