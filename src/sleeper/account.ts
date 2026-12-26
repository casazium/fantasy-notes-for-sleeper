/**
 * What the settings tab and league picker ask Sleeper: check a username, list the user's leagues by
 * season, and look up a league by ID or link. No Obsidian UI here, so the unit tests cover it.
 */
import type { TrackedLeague } from "../settingsData";
import { SleeperError, type SleeperClient } from "./client";
import { parseLeagueId } from "./derive";
import { pickerSeasons } from "./seasons";
import type { League } from "./types";

/** A short, readable reason a request failed. */
export function errorText(e: unknown): string {
  if (e instanceof SleeperError) return e.status === 0 ? "Couldn't reach Sleeper. Check your connection and try again." : `Sleeper answered with an error (${e.status}). Try again later.`;
  return e instanceof Error ? e.message : String(e);
}

export interface CheckedUser {
  username: string;
  userId: string;
  displayName: string;
}

/** Resolves a username to its user, or says why it couldn't. */
export async function checkUsername(client: SleeperClient, text: string): Promise<{ user: CheckedUser } | { error: string }> {
  const username = text.trim();
  if (!username) return { error: "Enter your Sleeper username." };
  try {
    const u = await client.getUser(username);
    if (!u?.user_id) return { error: `There is no Sleeper user named "${username}".` };
    return { user: { username: u.username || username, userId: u.user_id, displayName: u.display_name || u.username || username } };
  } catch (e) {
    return { error: errorText(e) };
  }
}

/** A league as the picker and the tracked list show it, or null if it has no ID. */
export function toTracked(l: League): TrackedLeague | null {
  if (!l.league_id) return null;
  return { id: l.league_id, name: l.name || `League ${l.league_id}`, season: l.season ? String(l.season) : "" };
}

export interface PickerSeason {
  season: string;
  leagues: TrackedLeague[];
}

/**
 * The user's NFL leagues for the season before `league_season`, that season and the one after, newest
 * season first and leagues by name. A season whose list fails is left out and its error returned, so
 * the others still show.
 */
export async function loadPickerSeasons(client: SleeperClient, userId: string): Promise<{ seasons: PickerSeason[]; errors: string[] }> {
  let state;
  try {
    state = await client.getState();
  } catch (e) {
    return { seasons: [], errors: [errorText(e)] };
  }
  const seasons = state ? pickerSeasons(state) : [];
  if (seasons.length === 0) return { seasons: [], errors: ["Sleeper didn't say which season it is. Try again later."] };
  const errors: string[] = [];
  const results = await Promise.all(seasons.map(async (season) => {
    try {
      const leagues = (await client.getUserLeagues(userId, season)).map(toTracked).filter((l): l is TrackedLeague => l !== null);
      return { season: String(season), leagues: leagues.map((l) => ({ ...l, season: l.season || String(season) })).sort(byName) };
    } catch (e) {
      errors.push(`${season}: ${errorText(e)}`);
      return null;
    }
  }));
  return { seasons: results.filter((r): r is PickerSeason => r !== null).sort(bySeasonDesc), errors };
}

/**
 * The picker's groups with every tracked league in them, so a league added by ID (which the leagues
 * list may not show) can still be seen and untracked. A league the list already has is not repeated.
 */
export function withTracked(seasons: readonly PickerSeason[], tracked: readonly TrackedLeague[]): PickerSeason[] {
  const out = seasons.map((s) => ({ season: s.season, leagues: [...s.leagues] }));
  const listed = new Set(out.flatMap((s) => s.leagues.map((l) => l.id)));
  for (const l of tracked) {
    if (listed.has(l.id)) continue;
    let group = out.find((s) => s.season === l.season);
    if (!group) out.push(group = { season: l.season, leagues: [] });
    group.leagues.push(l);
    group.leagues.sort(byName);
  }
  return out.sort(bySeasonDesc);
}

/**
 * The league a pasted ID or link names, or why it can't be added. An ID doesn't
 * say its sport, and other sports' player IDs are also NFL players' IDs, so only NFL leagues are accepted.
 */
export async function lookupLeague(client: SleeperClient, text: string): Promise<{ league: TrackedLeague } | { error: string }> {
  const parsed = parseLeagueId(text);
  if ("error" in parsed) return parsed;
  try {
    const league = await client.getLeague(parsed.id);
    const tracked = league ? toTracked({ ...league, league_id: league.league_id || parsed.id }) : null;
    if (tracked && league?.sport && league.sport !== "nfl") return { error: `"${tracked.name}" isn't an NFL league. Only NFL leagues can be synced.` };
    return tracked ? { league: tracked } : { error: `There is no Sleeper league with the ID ${parsed.id}.` };
  } catch (e) {
    return { error: errorText(e) };
  }
}

const byName = (a: TrackedLeague, b: TrackedLeague) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
/** Newest first; a league with no season goes last. */
const bySeasonDesc = (a: PickerSeason, b: PickerSeason) => (Number(b.season) || 0) - (Number(a.season) || 0);
