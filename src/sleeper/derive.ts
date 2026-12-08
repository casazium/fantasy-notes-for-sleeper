/**
 * Values Sleeper doesn't give directly, computed as PROPOSAL.md's "Deriving values from the API" says.
 * Pure: no Obsidian calls, so the unit tests cover every rule.
 */
import type { DraftPick, LeagueUser, Matchup, Player, Roster, Transaction } from "./types";

export const INVALID_LEAGUE_MESSAGE =
  "That isn't a league ID or a league's address. Open the league on sleeper.com and copy the address from the browser.";

/**
 * A league ID from what the user pasted: all digits is the ID; otherwise the digits after `/leagues/`
 * in a sleeper.com or sleeper.app address, with or without `/beta`. Anything else (invite links too)
 * is an error.
 */
export function parseLeagueId(text: string): { id: string } | { error: string } {
  const s = text.trim();
  if (/^\d+$/.test(s)) return { id: s };
  const m = /^(?:https?:\/\/)?(?:www\.)?sleeper\.(?:com|app)\/(?:beta\/)?leagues\/(\d+)(?:[/?#]|$)/i.exec(s);
  return m ? { id: m[1] } : { error: INVALID_LEAGUE_MESSAGE };
}

function ownerOf(roster: Roster, users: readonly LeagueUser[]): LeagueUser | undefined {
  return roster.owner_id ? users.find((u) => u.user_id === roster.owner_id) : undefined;
}

/** The owner's team name, else their display name; `Team <roster_id>` for a roster without an owner. */
export function teamName(roster: Roster, users: readonly LeagueUser[]): string {
  const owner = ownerOf(roster, users);
  const name = owner?.metadata?.team_name?.trim() || owner?.display_name?.trim();
  return name || `Team ${roster.roster_id ?? "?"}`;
}

/** The owner's display name, or "(none)" for a roster without an owner. */
export function managerName(roster: Roster, users: readonly LeagueUser[]): string {
  return ownerOf(roster, users)?.display_name?.trim() || "(none)";
}

/** The user's roster: the one they own or co-own. Undefined if none. */
export function myRoster(rosters: readonly Roster[], userId: string | undefined): Roster | undefined {
  if (!userId) return undefined;
  return rosters.find((r) => r.owner_id === userId || (r.co_owners ?? []).includes(userId));
}

/** `whole + decimal / 100`, rounded to two decimals; missing parts count as 0. */
export function points(whole: number | null | undefined, decimal: number | null | undefined): number {
  return Math.round(((whole ?? 0) + (decimal ?? 0) / 100) * 100) / 100;
}

export interface Standing {
  roster: Roster;
  wins: number;
  losses: number;
  ties: number;
  pointsFor: number;
  pointsAgainst: number;
  /** 1-based position in the plugin's order; no two teams share one. */
  rank: number;
}

/** Win percentage counting a tie as half a win; 0 with no games played. */
export function winPercentage(wins: number, losses: number, ties: number): number {
  const games = wins + losses + ties;
  return games === 0 ? 0 : (wins + ties / 2) / games;
}

/** Rosters by win percentage, then points for, then roster ID. */
export function standings(rosters: readonly Roster[]): Standing[] {
  return rosters
    .map((roster) => {
      const s = roster.settings ?? {};
      return {
        roster,
        wins: s.wins ?? 0,
        losses: s.losses ?? 0,
        ties: s.ties ?? 0,
        pointsFor: points(s.fpts, s.fpts_decimal),
        pointsAgainst: points(s.fpts_against, s.fpts_against_decimal),
        rank: 0,
      };
    })
    .sort((a, b) =>
      winPercentage(b.wins, b.losses, b.ties) - winPercentage(a.wins, a.losses, a.ties) ||
      b.pointsFor - a.pointsFor ||
      (a.roster.roster_id ?? 0) - (b.roster.roster_id ?? 0))
    .map((s, i) => ({ ...s, rank: i + 1 }));
}

export type ScoringType = "ppr" | "half_ppr" | "standard" | "custom";

/** From `scoring_settings.rec`: 1 PPR, 0.5 half PPR, 0 or missing standard, anything else custom. */
export function scoringType(rec: number | null | undefined): ScoringType {
  if (rec === null || rec === undefined || rec === 0) return "standard";
  if (rec === 1) return "ppr";
  if (rec === 0.5) return "half_ppr";
  return "custom";
}

/** `roster_positions` counted by slot, in the order slots first appear: "QB 1, RB 2, BN 6". */
export function rosterSlots(positions: readonly string[] | null | undefined): string {
  const counts = new Map<string, number>();
  for (const p of positions ?? []) counts.set(p, (counts.get(p) ?? 0) + 1);
  return [...counts].map(([slot, n]) => `${slot} ${n}`).join(", ");
}

/** `first_name last_name`; team defenses (position DEF) get " Defense" added. */
export function playerName(player: Player): string {
  const name = [player.first_name, player.last_name].map((s) => s?.trim() ?? "").filter(Boolean).join(" ");
  return player.position === "DEF" && name ? `${name} Defense` : name;
}

/** Text for the note body: the status as given, or "No injury reported". */
export function injuryText(status: string | null | undefined): string {
  return status?.trim() || "No injury reported";
}

export interface RosterSections {
  /** In slot order; null is an empty slot (Sleeper's "0"). */
  starters: (string | null)[];
  bench: string[];
  reserve: string[];
  taxi: string[];
}

/** Starters, reserve and taxi as given; bench is every other player in `players`. */
export function rosterSections(roster: Roster): RosterSections {
  const starters = (roster.starters ?? []).map((id) => (id === "0" ? null : id));
  const reserve = [...(roster.reserve ?? [])];
  const taxi = [...(roster.taxi ?? [])];
  const placed = new Set<string>([...starters.filter((id): id is string => id !== null), ...reserve, ...taxi]);
  const bench = (roster.players ?? []).filter((id) => !placed.has(id));
  return { starters, bench, reserve, taxi };
}

/** Every player in any of the four sections. */
export function rosteredPlayers(roster: Roster): Set<string> {
  const s = rosterSections(roster);
  return new Set([...s.starters.filter((id): id is string => id !== null), ...s.bench, ...s.reserve, ...s.taxi]);
}

export interface Game {
  matchupId: number;
  sides: { rosterId: number; points: number }[];
}

/** Rosters with the same `matchup_id` play each other; a null `matchup_id` means "No game". */
export function pairings(matchups: readonly Matchup[]): { games: Game[]; noGame: number[] } {
  const games = new Map<number, Game>();
  const noGame: number[] = [];
  for (const m of matchups) {
    if (m.roster_id === undefined) continue;
    if (m.matchup_id === null || m.matchup_id === undefined) {
      noGame.push(m.roster_id);
      continue;
    }
    let game = games.get(m.matchup_id);
    if (!game) games.set(m.matchup_id, (game = { matchupId: m.matchup_id, sides: [] }));
    game.sides.push({ rosterId: m.roster_id, points: m.points ?? 0 });
  }
  for (const g of games.values()) g.sides.sort((a, b) => a.rosterId - b.rosterId);
  return { games: [...games.values()].sort((a, b) => a.matchupId - b.matchupId), noGame: noGame.sort((a, b) => a - b) };
}

/** Only transactions with `status: complete`. */
export function completedTransactions(txs: readonly Transaction[]): Transaction[] {
  return txs.filter((t) => t.status === "complete");
}

const easternFormat = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });

/** `created` (milliseconds) as a US Eastern `YYYY-MM-DD`, the same on every device. Empty if missing. */
export function easternDate(created: number | null | undefined): string {
  if (typeof created !== "number" || !Number.isFinite(created)) return "";
  const parts = Object.fromEntries(easternFormat.formatToParts(new Date(created)).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/** The FAAB bid of a waiver claim; undefined for other types or without a bid. */
export function waiverBid(tx: Transaction): number | undefined {
  const bid = tx.type === "waiver" ? tx.settings?.waiver_bid : undefined;
  return typeof bid === "number" ? bid : undefined;
}

/** FAAB moved between teams (in a trade): `waiver_budget`, without empty entries. */
export function budgetTransfers(tx: Transaction): { sender: number; receiver: number; amount: number }[] {
  return (tx.waiver_budget ?? [])
    .filter((b) => typeof b.sender === "number" && typeof b.receiver === "number" && typeof b.amount === "number")
    .map((b) => ({ sender: b.sender as number, receiver: b.receiver as number, amount: b.amount as number }));
}

/**
 * `<season> round <n> (<original team>'s pick)`, the original team named by `teamOf(roster_id)` and
 * written by `show` (a link to its note, say). A name ending in s takes only an apostrophe:
 * "Hail Mary Heroes' pick".
 */
export function draftPickLabel(pick: DraftPick, teamOf: (rosterId: number) => string, show: (rosterId: number, name: string) => string = (_, name) => name): string {
  const head = `${pick.season ?? "?"} round ${pick.round ?? "?"}`;
  if (typeof pick.roster_id !== "number") return `${head} (unknown team's pick)`;
  const name = teamOf(pick.roster_id);
  return `${head} (${show(pick.roster_id, name)}${possessive(name).slice(name.length)} pick)`;
}

/** `name's`, or `name'` for a name ending in s or S. */
export function possessive(name: string): string {
  return /s$/i.test(name) ? `${name}'` : `${name}'s`;
}
