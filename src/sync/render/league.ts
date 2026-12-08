import { rosterSlots, scoringType, type ScoringType } from "../../sleeper/derive";
import { cell, pts, record, seasonProperty, type LeagueModel, type Links, type Rendered } from "./common";

const SCORING_LABEL: Record<ScoringType, string> = { ppr: "PPR", half_ppr: "Half PPR", standard: "Standard scoring", custom: "Custom scoring" };

export const STANDINGS_NOTE = "Ranked by win percentage, then points for. This order can differ from the league's own tiebreakers and divisions.";

/** A league note: settings and a standings table linking every team. */
export function renderLeague(m: LeagueModel, links: Links): Rendered {
  const scoring = scoringType(m.league.scoring_settings?.rec);
  const slots = rosterSlots(m.league.roster_positions);
  const head = [`**${m.name}**`, m.season ? `${m.season} season` : "", SCORING_LABEL[scoring], `${m.teams.length} ${m.teams.length === 1 ? "team" : "teams"}`].filter(Boolean).join(" · ");
  const lines = [head];
  if (slots) lines.push(`Roster slots: ${slots}`);
  if (m.myTeam) lines.push(`Your team: ${links.body(m.myTeam.ref, m.myTeam.name)}`);
  lines.push("", "### Standings", "");
  if (m.teams.length === 0) {
    lines.push("No teams yet.");
  } else {
    lines.push("| Rank | Team | Manager | Record | Points for | Points against |", "| ---: | --- | --- | --- | ---: | ---: |");
    for (const t of m.teams) {
      const s = t.standing;
      lines.push(`| ${s.rank} | ${cell(links.body(t.ref, t.name))} | ${cell(t.manager)} | ${record(s)} | ${pts(s.pointsFor)} | ${pts(s.pointsAgainst)} |`);
    }
    lines.push("", STANDINGS_NOTE);
  }
  return {
    properties: {
      sleeper_type: "league",
      sleeper_id: m.id,
      league_name: m.name,
      sleeper_season: seasonProperty(m.season),
      scoring,
      roster_slots: slots || null,
      sleeper_teams: m.teams.length,
      my_team: m.myTeam ? links.prop(m.myTeam.ref, m.myTeam.name) : null,
    },
    body: lines.join("\n"),
  };
}
