/**
 * Draft rules from PROPOSAL.md's "Version 0.2: draft notes": which drafts get a note and what each is
 * called, pick labels, who made a pick and whom they chose, and who owns each future pick in a dynasty
 * league. Pure: no Obsidian calls, so the unit tests cover every rule.
 */
import type { Draft, DraftPick, DraftSelection, League, Player } from "./types";
import { playerName } from "./derive";
import { seasonNumber } from "./seasons";

/** How many seasons ahead a dynasty league's picks are listed: Sleeper's usual trading window. */
export const FUTURE_SEASONS = 3;

const STARTED = new Set(["drafting", "complete"]);

export interface StartedDraft {
  id: string;
  draft: Draft;
  /** "Draft" for the league's first draft by `created`, then "Draft 2", and so on. */
  noteName: string;
}

const hasId = (d: Draft): d is Draft & { draft_id: string } => typeof d.draft_id === "string" && d.draft_id !== "";

/**
 * The drafts that get a note: those that are `drafting` or `complete`. They are numbered among all the
 * league's drafts, oldest first by `created`, so a draft keeps its number when a later one starts.
 */
export function startedDrafts(drafts: readonly Draft[]): StartedDraft[] {
  const all = drafts.filter(hasId).sort((a, b) => (a.created ?? 0) - (b.created ?? 0) || a.draft_id.localeCompare(b.draft_id));
  return all
    .map((draft, i) => ({ id: draft.draft_id, draft, noteName: i === 0 ? "Draft" : `Draft ${i + 1}` }))
    .filter((d) => STARTED.has(d.draft.status ?? ""));
}

/** Whether a draft for this season has started, so that season's picks are no longer future picks. */
export function seasonDraftStarted(drafts: readonly Draft[], season: string | number | undefined): boolean {
  const n = seasonNumber(season);
  return drafts.some((d) => seasonNumber(d.season) === n && STARTED.has(d.status ?? ""));
}

/** The roster that made a pick. Sleeper's docs show it as a string; live responses give a number. */
export function selectionRosterId(pick: DraftSelection): number | undefined {
  const r = pick.roster_id;
  if (typeof r === "number") return Number.isInteger(r) ? r : undefined;
  return typeof r === "string" && /^\d+$/.test(r.trim()) ? Number(r.trim()) : undefined;
}

/** The picks made so far, in draft order. Entries without a pick number are dropped. */
export function draftOrder(picks: readonly DraftSelection[]): DraftSelection[] {
  return picks.filter((p) => typeof p.pick_no === "number" && p.pick_no > 0).sort((a, b) => (a.pick_no as number) - (b.pick_no as number));
}

/** Teams in the draft: its `settings.teams`, else the highest draft slot among its picks. */
export function draftTeams(draft: Draft, picks: readonly DraftSelection[]): number {
  const teams = draft.settings?.teams;
  if (typeof teams === "number" && teams > 0) return teams;
  return picks.reduce((max, p) => (typeof p.draft_slot === "number" && p.draft_slot > max ? p.draft_slot : max), 0);
}

/**
 * `<round>.<nn>`, with `nn` the pick within its round: pick 13 of a 10-team draft is `2.03`. When the
 * round or team count doesn't give a pick in the round, the overall pick number is used instead.
 */
export function pickLabel(round: number | undefined, pickNo: number, teams: number): string {
  if (typeof round === "number" && round >= 1 && teams > 0) {
    const inRound = pickNo - (round - 1) * teams;
    if (inRound >= 1 && inRound <= teams) return `${round}.${String(inRound).padStart(2, "0")}`;
  }
  return String(pickNo);
}

/**
 * The chosen player's name: from the player database when it has them, else the pick's own
 * `metadata.first_name` and `last_name`, else the player ID.
 */
export function selectionName(pick: DraftSelection, player: Player | undefined): string {
  const fromCache = player ? playerName(player) : "";
  if (fromCache) return fromCache;
  const m = pick.metadata;
  const fromPick = playerName({ first_name: m?.first_name, last_name: m?.last_name, position: m?.position });
  return fromPick || pick.player_id?.trim() || "Unknown player";
}

/** The auction price (`metadata.amount`*), when there is one. */
export function auctionPrice(pick: DraftSelection): number | undefined {
  const a = pick.metadata?.amount;
  if (typeof a === "number") return Number.isFinite(a) ? a : undefined;
  return typeof a === "string" && /^\d+(\.\d+)?$/.test(a.trim()) ? Number(a.trim()) : undefined;
}

/** Whether the league is dynasty (`settings.type`* 2). */
export function isDynasty(league: League): boolean {
  return league.settings?.type === 2;
}

/** One pick for a coming draft: its season and round, the team it originally belonged to, and its owner. */
export interface PickHolding {
  season: number;
  round: number;
  original: number;
  owner: number;
}

const positiveInt = (x: unknown): x is number => typeof x === "number" && Number.isInteger(x) && x > 0;

/**
 * Every pick for a coming draft and who owns it.
 *
 * For a dynasty league with `settings.draft_rounds`*, that is rounds 1 to `draft_rounds` of the next
 * {@link FUTURE_SEASONS} seasons (and of the league's own season while its draft hasn't started) for
 * every team, plus any later season or round that appears in `traded`. For any other league it is only
 * the picks that another team owns now. A pick's owner is its `traded` entry's `owner_id`, otherwise its original team.
 * Sorted by season, round, then original team.
 */
export function futurePicks(league: League, rosterIds: readonly number[], traded: readonly DraftPick[], ownDraftStarted: boolean): PickHolding[] {
  const base = seasonNumber(league.season);
  if (Number.isNaN(base)) return [];
  const first = ownDraftStarted ? base + 1 : base;
  const owners = new Map<string, PickHolding>();
  const key = (season: number, round: number, original: number) => `${season}:${round}:${original}`;

  const rounds = league.settings?.draft_rounds;
  const full = isDynasty(league) && positiveInt(rounds);
  if (full) {
    for (let season = first; season <= base + FUTURE_SEASONS; season++) {
      for (let round = 1; round <= rounds; round++) {
        for (const original of rosterIds) owners.set(key(season, round, original), { season, round, original, owner: original });
      }
    }
  }
  for (const t of traded) {
    const season = seasonNumber(t.season);
    if (Number.isNaN(season) || season < first || !positiveInt(t.round) || !positiveInt(t.roster_id) || !positiveInt(t.owner_id)) continue;
    // Outside a full dynasty list, a pick traded back to its original team isn't worth a line.
    if (!full && t.owner_id === t.roster_id) continue;
    owners.set(key(season, t.round, t.roster_id), { season, round: t.round, original: t.roster_id, owner: t.owner_id });
  }
  return [...owners.values()].sort((a, b) => a.season - b.season || a.round - b.round || a.original - b.original);
}

/** A team's view of {@link futurePicks}: the picks it owns, and its own picks that another team owns now. */
export function teamPicks(holdings: readonly PickHolding[], rosterId: number): { owned: PickHolding[]; tradedAway: PickHolding[] } {
  return {
    owned: holdings.filter((h) => h.owner === rosterId),
    tradedAway: holdings.filter((h) => h.original === rosterId && h.owner !== rosterId),
  };
}
