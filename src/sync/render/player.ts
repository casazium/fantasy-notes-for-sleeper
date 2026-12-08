import { injuryText } from "../../sleeper/derive";
import { nflTeamName } from "../../sleeper/nflTeams";
import type { Player } from "../../sleeper/types";
import type { Links, NoteRef, Rendered } from "./common";
import { playerDraftLine, type PlayerDraftPick } from "./draft";

/** One team that rosters the player, and its league. */
export interface Rostering {
  team: NoteRef;
  teamName: string;
  league: NoteRef;
  leagueName: string;
}

/**
 * A player note: position, NFL team, injury status and every tracked team that rosters them. `player`
 * is empty when the database doesn't know them. `rostering` and `drafted` (where tracked leagues drafted
 * them) are in the order to list.
 */
export function renderPlayer(id: string, player: Player, rostering: readonly Rostering[], links: Links, drafted: readonly PlayerDraftPick[] = []): Rendered {
  const position = player.position?.trim() || null;
  const team = player.team?.trim() || null;
  const injury = player.injury_status?.trim() || null;
  const what = [position, nflTeamName(team)].filter(Boolean).join(", ");
  const lines = [`**${what}.** ${injuryText(injury)}${/[.!?]$/.test(injuryText(injury)) ? "" : "."}`];
  if (rostering.length === 0) {
    lines.push("Not rostered in a tracked league.");
  } else {
    lines.push(`Rostered by ${rostering.map((r) => `${links.body(r.team, r.teamName)} in ${links.body(r.league, r.leagueName)}`).join("; ")}.`);
  }
  for (const d of drafted) lines.push(playerDraftLine(d, links));
  const leagues: Rostering[] = [];
  for (const r of rostering) if (!leagues.some((l) => l.league.id === r.league.id)) leagues.push(r);
  return {
    properties: {
      sleeper_type: "player",
      sleeper_id: id,
      sleeper_position: position,
      nfl_team: team,
      injury_status: injury,
      rostered_by: rostering.map((r) => links.prop(r.team, r.teamName)),
      sleeper_leagues: leagues.map((r) => links.prop(r.league, r.leagueName)),
    },
    body: lines.join("\n"),
  };
}
