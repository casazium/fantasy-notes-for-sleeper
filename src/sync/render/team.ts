import { playerName, rosterSections } from "../../sleeper/derive";
import type { Player } from "../../sleeper/types";
import { leagueRef, playerRef, pts, record, seasonProperty, type LeagueModel, type Links, type Rendered, type TeamModel } from "./common";

/** Slots that are not starting spots: the rest of `roster_positions`, in order, label the starters. */
const NOT_STARTING = new Set(["BN", "IR", "TAXI"]);

/** A player's display name: from the player database, or `Player <id>` if it doesn't know them. */
export function displayName(id: string, players: Readonly<Record<string, Player>>): string {
  const p = Object.prototype.hasOwnProperty.call(players, id) ? players[id] : undefined;
  return (p && playerName(p)) || `Player ${id}`;
}

/** A team note: manager, record, points and the roster in four sections, each player linked. */
export function renderTeam(m: LeagueModel, t: TeamModel, players: Readonly<Record<string, Player>>, links: Links): Rendered {
  const s = t.standing;
  const link = (id: string) => links.body(playerRef(id), displayName(id, players));
  const position = (id: string) => (Object.prototype.hasOwnProperty.call(players, id) ? players[id].position : undefined);
  const sections = rosterSections(t.roster);
  const slots = (m.league.roster_positions ?? []).filter((p) => !NOT_STARTING.has(p));

  const lines = [
    [`**${t.name}**`, links.body(leagueRef(m.id), m.name), m.season ? `${m.season} season` : ""].filter(Boolean).join(" · "),
    `Manager: ${t.manager}`,
    `Record ${record(s)} · rank ${s.rank} of ${m.teams.length} · ${pts(s.pointsFor)} points for, ${pts(s.pointsAgainst)} against`,
    "",
    "### Starters",
    "",
  ];
  if (sections.starters.length === 0) lines.push("None set.");
  sections.starters.forEach((id, i) => lines.push(`- ${slots[i] ?? "Starter"}: ${id === null ? "(empty)" : link(id)}`));
  const list = (title: string, ids: string[], always: boolean) => {
    if (ids.length === 0 && !always) return;
    lines.push("", `### ${title}`, "");
    if (ids.length === 0) lines.push("None.");
    for (const id of ids) {
      const pos = position(id);
      lines.push(`- ${link(id)}${pos ? ` (${pos})` : ""}`);
    }
  };
  list("Bench", sections.bench, true);
  list("Reserve", sections.reserve, false);
  list("Taxi", sections.taxi, false);

  return {
    properties: {
      sleeper_type: "team",
      sleeper_id: t.ref.id,
      sleeper_league: links.prop(leagueRef(m.id), m.name),
      sleeper_season: seasonProperty(m.season),
      team_name: t.name,
      manager: t.manager,
      wins: s.wins,
      losses: s.losses,
      ties: s.ties,
      points_for: s.pointsFor,
      points_against: s.pointsAgainst,
      sleeper_rank: s.rank,
    },
    body: lines.join("\n"),
  };
}
