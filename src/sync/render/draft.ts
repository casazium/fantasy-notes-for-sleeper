import { auctionPrice, draftTeams, pickLabel, selectionName, selectionRosterId, type StartedDraft } from "../../sleeper/drafts";
import type { DraftSelection, Player } from "../../sleeper/types";
import { cell, draftRef, leagueRef, playerRef, seasonProperty, teamRef, type LeagueModel, type Links, type NoteRef, type Rendered } from "./common";

const TYPE_LABEL: Record<string, string> = { snake: "Snake draft", linear: "Linear draft", auction: "Auction draft" };

/** One pick of a player, for the line in their player note. */
export interface PlayerDraftPick {
  draft: NoteRef;
  /** The draft note's link text, such as "Dynasty Bros 2027 Draft". */
  draftName: string;
  season: number;
  leagueName: string;
  pickNo: number;
  label: string;
  /** The picking team, or undefined when the pick names none. */
  team: NoteRef | undefined;
  teamName: string;
  price: number | undefined;
  keeper: boolean;
}

/** How the draft is named in links from player notes: the league, the season and the note's name. */
export function draftDisplayName(m: LeagueModel, d: StartedDraft): string {
  return [m.name, d.draft.season ?? m.season, d.noteName].filter(Boolean).join(" ");
}

/** The picks of one draft, in order, as each player note shows them. */
export function draftPicksByPlayer(m: LeagueModel, d: StartedDraft, picks: readonly DraftSelection[]): Map<string, PlayerDraftPick[]> {
  const teams = draftTeams(d.draft, picks);
  const draftName = draftDisplayName(m, d);
  const season = seasonProperty(d.draft.season ?? m.season) ?? 0;
  const out = new Map<string, PlayerDraftPick[]>();
  for (const p of picks) {
    const id = p.player_id?.trim();
    if (!id) continue;
    const pickNo = p.pick_no as number;
    const roster = selectionRosterId(p);
    const entry: PlayerDraftPick = {
      draft: draftRef(d.id), draftName, season, leagueName: m.name, pickNo, label: pickLabel(p.round, pickNo, teams),
      team: roster === undefined ? undefined : teamRef(m.id, roster), teamName: teamNameOf(m, roster), price: auctionPrice(p), keeper: p.is_keeper === true,
    };
    out.set(id, [...(out.get(id) ?? []), entry]);
  }
  return out;
}

function teamNameOf(m: LeagueModel, roster: number | undefined): string {
  if (roster === undefined) return "Team ?";
  return m.teams.find((t) => t.rosterId === roster)?.name ?? `Team ${roster}`;
}

/** The player note's line for one pick. */
export function playerDraftLine(p: PlayerDraftPick, links: Links): string {
  const team = p.team ? links.body(p.team, p.teamName) : p.teamName;
  const how = p.price !== undefined ? `for $${p.price}` : `${p.label} (${p.pickNo} overall)`;
  return `Drafted ${how} by ${team} in ${links.body(p.draft, p.draftName)}${p.keeper ? " as a keeper" : ""}.`;
}

/**
 * A draft note: its type, teams, rounds and status, then every pick made so far, a table per round.
 * `picks` are in draft order. Players without a note are written as plain text.
 */
export function renderDraft(m: LeagueModel, d: StartedDraft, picks: readonly DraftSelection[], players: Readonly<Record<string, Player>>, links: Links): Rendered {
  const draft = d.draft;
  const teams = draftTeams(draft, picks);
  const rounds = draft.settings?.rounds;
  const type = draft.type?.trim() ?? "";
  const auction = type === "auction" || picks.some((p) => auctionPrice(p) !== undefined);
  const season = draft.season ?? m.season;

  const facts = [TYPE_LABEL[type] ?? (type ? `${type} draft` : "Draft")];
  if (teams > 0) facts.push(`${teams} teams`);
  if (typeof rounds === "number" && rounds > 0) facts.push(`${rounds} rounds`);
  const status = draft.status === "complete" ? "Complete" : `In progress: ${picks.length} ${picks.length === 1 ? "pick" : "picks"} so far`;

  const lines = [[`**${d.noteName}**`, links.body(leagueRef(m.id), m.name), season ? `${season} season` : ""].filter(Boolean).join(" · "), "", `${facts.join(", ")}. ${status}.`];
  if (picks.length === 0) lines.push("", "No picks yet.");

  const byRound = new Map<number | undefined, DraftSelection[]>();
  for (const p of picks) {
    const r = typeof p.round === "number" && p.round >= 1 ? p.round : undefined;
    byRound.set(r, [...(byRound.get(r) ?? []), p]);
  }
  const header = auction ? "| Pick | Overall | Team | Player | Position | Price |\n| --- | --- | --- | --- | --- | --- |" : "| Pick | Overall | Team | Player | Position |\n| --- | --- | --- | --- | --- |";
  // Rounds in order, and picks without a round last.
  const order = [...byRound].sort(([a], [b]) => (a ?? Infinity) - (b ?? Infinity));
  for (const [round, list] of order) {
    lines.push("", round === undefined ? "### Other picks" : `### Round ${round}`, "", header);
    for (const p of list) {
      const pickNo = p.pick_no as number;
      const roster = selectionRosterId(p);
      const name = teamNameOf(m, roster);
      const team = roster === undefined ? name : links.body(teamRef(m.id, roster), name);
      const id = p.player_id?.trim() ?? "";
      const known = id && Object.prototype.hasOwnProperty.call(players, id) ? players[id] : undefined;
      const playerName = selectionName(p, known);
      const player = (id ? links.body(playerRef(id), playerName) : playerName) + (p.is_keeper === true ? " (keeper)" : "");
      const position = known?.position?.trim() || p.metadata?.position?.trim() || "";
      const price = auctionPrice(p);
      const cells = [pickLabel(p.round, pickNo, teams), String(pickNo), team, player, position];
      if (auction) cells.push(price === undefined ? "" : `$${price}`);
      lines.push(`| ${cells.map(cell).join(" | ")} |`);
    }
  }

  return {
    properties: {
      sleeper_type: "draft",
      sleeper_id: d.id,
      sleeper_league: links.prop(leagueRef(m.id), m.name),
      sleeper_season: seasonProperty(season),
      draft_type: type || null,
      draft_status: draft.status ?? null,
      sleeper_rounds: typeof rounds === "number" && rounds > 0 ? rounds : null,
      sleeper_count: picks.length,
    },
    body: lines.join("\n"),
  };
}
