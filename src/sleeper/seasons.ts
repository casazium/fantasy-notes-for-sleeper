/**
 * League status and the weeks to sync, as PROPOSAL.md's "Seasons" says. Pure.
 * "Current" is always a league's own season, compared with `state/nfl`; a league's own `status` is never
 * used, because it turns `in_season` as soon as its draft finishes.
 */
import type { NflState } from "./types";

export type LeagueStatus = "not_started" | "in_season" | "over";

/** A season string ("2026") as a number; NaN if it isn't one. */
export function seasonNumber(season: string | number | null | undefined): number {
  if (typeof season === "number") return Number.isInteger(season) ? season : NaN;
  return season && /^\d{4}$/.test(season.trim()) ? Number(season.trim()) : NaN;
}

export function leagueStatus(leagueSeason: string | number | undefined, state: NflState): LeagueStatus {
  const league = seasonNumber(leagueSeason);
  const nfl = seasonNumber(state.season);
  if (Number.isNaN(league) || Number.isNaN(nfl)) return "not_started";
  if (league > nfl) return "not_started";
  if (league < nfl) return "over";
  switch (state.season_type) {
    case "regular":
    case "post":
      return "in_season";
    case "off":
      return "over";
    default:
      return "not_started"; // "pre", or anything Sleeper adds later
  }
}

const positive = (n: number | null | undefined): n is number => typeof n === "number" && Number.isInteger(n) && n > 0;

/** `playoff_week_start + ceil(log2(playoff_teams)) - 1`, capped at 18; 17 if either setting is missing. */
export function lastWeek(settings: { playoff_week_start?: number | null; playoff_teams?: number | null } | null | undefined): number {
  const start = settings?.playoff_week_start;
  const teams = settings?.playoff_teams;
  if (!positive(start) || !positive(teams)) return 17;
  return Math.max(1, Math.min(18, start + Math.ceil(Math.log2(teams)) - 1));
}

/** Week numbers to sync for a league: none, 1 to `state.week` (capped), or 1 to the last week. */
export function weeksToSync(
  leagueSeason: string | number | undefined,
  state: NflState,
  settings: { playoff_week_start?: number | null; playoff_teams?: number | null } | null | undefined,
): number[] {
  const last = lastWeek(settings);
  const status = leagueStatus(leagueSeason, state);
  const upTo = status === "over" ? last : status === "in_season" ? Math.min(last, positive(state.week) ? state.week : 0) : 0;
  return Array.from({ length: upTo }, (_, i) => i + 1);
}

/** The league picker's seasons: the one before `league_season`, that season and the one after. */
export function pickerSeasons(state: NflState): number[] {
  const s = seasonNumber(state.league_season);
  return Number.isNaN(s) ? [] : [s - 1, s, s + 1];
}
