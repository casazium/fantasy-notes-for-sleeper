import { playerName, possessive, rosterSections } from "../../sleeper/derive";
import { teamPicks, type PickHolding } from "../../sleeper/drafts";
import type { Player } from "../../sleeper/types";
import { leagueRef, playerRef, pts, record, seasonProperty, teamRef, type LeagueModel, type Links, type Rendered, type TeamModel } from "./common";

/** Slots that are not starting spots: the rest of `roster_positions`, in order, label the starters. */
const NOT_STARTING = new Set(["BN", "IR", "TAXI"]);

/** A player's display name: from the player database, or `Player <id>` if it doesn't know them. */
export function displayName(id: string, players: Readonly<Record<string, Player>>): string {
  const p = Object.prototype.hasOwnProperty.call(players, id) ? players[id] : undefined;
  return (p && playerName(p)) || `Player ${id}`;
}

/**
 * A team note: manager, record, points and the roster in four sections, each player linked. `picks` is
 * the league's future picks (0.2): the team's own and traded ones are listed under Draft picks.
 */
export function renderTeam(m: LeagueModel, t: TeamModel, players: Readonly<Record<string, Player>>, links: Links, picks: readonly PickHolding[] = []): Rendered {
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
  lines.push(...draftPicksSection(m, t.rosterId, picks, links));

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

/**
 * The Draft picks section: by season, the rounds the team owns (another team's pick names that team),
 * then its own picks another team owns now. Empty when the team has neither.
 */
function draftPicksSection(m: LeagueModel, rosterId: number, picks: readonly PickHolding[], links: Links): string[] {
  const { owned, tradedAway } = teamPicks(picks, rosterId);
  if (owned.length === 0 && tradedAway.length === 0) return [];
  const name = (r: number) => m.teams.find((t) => t.rosterId === r)?.name ?? `Team ${r}`;
  const team = (r: number) => links.body(teamRef(m.id, r), name(r));
  const lines = ["", "### Draft picks", ""];
  if (owned.length === 0) lines.push("None.");
  const seasons = [...new Set(owned.map((h) => h.season))];
  for (const season of seasons) {
    const rounds = owned.filter((h) => h.season === season).map((h) =>
      h.original === rosterId ? `round ${h.round}` : `round ${h.round} (${team(h.original)}${possessive(name(h.original)).slice(name(h.original).length)} pick)`);
    lines.push(`- ${season}: ${rounds.join(", ")}`);
  }
  if (tradedAway.length > 0) lines.push("", `Traded away: ${tradedAway.map((h) => `${h.season} round ${h.round} to ${team(h.owner)}`).join(", ")}.`);
  return lines;
}
