/**
 * What the renderers share: note references, the link functions the sync engine gives them, and a
 * league's data in the shape the notes need. Pure: renderers never call Obsidian, so the unit tests
 * check every note's exact text.
 */
import { managerName, myRoster, standings, teamName, type Standing } from "../../sleeper/derive";
import type { League, LeagueUser, Roster } from "../../sleeper/types";
import type { NoteType } from "../../vault/paths";
import type { PropertyValue } from "../../vault/noteWriter";

export interface NoteRef {
  type: NoteType;
  id: string;
}

/**
 * Links from one note to others. A target without a note (for example a player whose note couldn't be
 * made this sync) comes back as its display name in plain text.
 */
export interface Links {
  prop(to: NoteRef, display: string): string;
  body(to: NoteRef, display: string): string;
}

export interface Rendered {
  properties: Record<string, PropertyValue>;
  body: string;
}

export interface TeamModel {
  ref: NoteRef;
  rosterId: number;
  name: string;
  manager: string;
  standing: Standing;
  roster: Roster;
}

export interface LeagueModel {
  ref: NoteRef;
  id: string;
  name: string;
  /** The league's own season, as text ("" if Sleeper left it out). */
  season: string;
  league: League;
  /** In standings order. */
  teams: TeamModel[];
  myTeam: TeamModel | undefined;
}

export const leagueRef = (id: string): NoteRef => ({ type: "league", id });
export const teamRef = (leagueId: string, rosterId: number): NoteRef => ({ type: "team", id: `${leagueId}:${rosterId}` });
export const playerRef = (id: string): NoteRef => ({ type: "player", id });
export const draftRef = (id: string): NoteRef => ({ type: "draft", id });

/** A league's teams in standings order, with names and managers. Rosters without a `roster_id` are left out. */
export function leagueModel(id: string, league: League, users: readonly LeagueUser[], rosters: readonly Roster[], userId: string): LeagueModel {
  const withId = rosters.filter((r) => typeof r.roster_id === "number");
  const mine = myRoster(withId, userId);
  const teams = standings(withId).map((standing): TeamModel => {
    const rosterId = standing.roster.roster_id as number;
    return { ref: teamRef(id, rosterId), rosterId, name: teamName(standing.roster, users), manager: managerName(standing.roster, users), standing, roster: standing.roster };
  });
  return {
    ref: leagueRef(id),
    id,
    name: league.name?.trim() || `League ${id}`,
    season: league.season ? String(league.season) : "",
    league,
    teams,
    myTeam: mine ? teams.find((t) => t.roster === mine) : undefined,
  };
}

/** The season as a number property, or empty. */
export function seasonProperty(season: string): number | null {
  const n = Number(season);
  return season !== "" && Number.isInteger(n) ? n : null;
}

/** Text safe inside a table cell: `|` escaped (wikilinks with an alias included, as Obsidian expects). */
export function cell(text: string): string {
  return text.replace(/\|/g, "\\|");
}

/** Points with two decimals. */
export function pts(n: number): string {
  return n.toFixed(2);
}

export function record(s: Standing): string {
  return `${s.wins}-${s.losses}-${s.ties}`;
}
