import { pairings } from "../../sleeper/derive";
import type { Matchup } from "../../sleeper/types";
import { cell, leagueRef, pts, seasonProperty, teamRef, type LeagueModel, type Links, type Rendered } from "./common";

/** A matchup note: one row per game with both teams linked and their points, then teams without a game. */
export function renderMatchup(m: LeagueModel, week: number, matchups: readonly Matchup[], links: Links): Rendered {
  const { games, noGame } = pairings(matchups);
  const team = (rosterId: number) => {
    const t = m.teams.find((x) => x.rosterId === rosterId);
    return links.body(teamRef(m.id, rosterId), t?.name ?? `Team ${rosterId}`);
  };
  const lines = [[`**Week ${week}**`, links.body(leagueRef(m.id), m.name), m.season ? `${m.season} season` : ""].filter(Boolean).join(" · "), ""];
  if (games.length === 0 && noGame.length === 0) {
    lines.push("No games this week.");
  } else {
    if (games.length > 0) {
      lines.push("| Team | Points | Opponent | Points |", "| --- | ---: | --- | ---: |");
      for (const g of games) {
        // Sleeper pairs exactly two rosters per matchup_id; a lone one is shown without an opponent.
        const [a, b] = g.sides;
        lines.push(`| ${cell(team(a.rosterId))} | ${pts(a.points)} | ${b ? cell(team(b.rosterId)) : "(no opponent)"} | ${b ? pts(b.points) : ""} |`);
      }
    }
    if (noGame.length > 0) lines.push(...(games.length > 0 ? [""] : []), `No game: ${noGame.map(team).join(", ")}`);
  }
  return {
    properties: {
      sleeper_type: "matchup",
      sleeper_id: `${m.id}:${week}`,
      sleeper_league: links.prop(leagueRef(m.id), m.name),
      sleeper_season: seasonProperty(m.season),
      sleeper_week: week,
      pairings: games.length,
    },
    body: lines.join("\n"),
  };
}
