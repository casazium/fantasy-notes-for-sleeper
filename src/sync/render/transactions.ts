import { budgetTransfers, completedTransactions, draftPickLabel, easternDate, waiverBid } from "../../sleeper/derive";
import type { Player, Transaction } from "../../sleeper/types";
import { leagueRef, playerRef, seasonProperty, teamRef, type LeagueModel, type Links, type Rendered } from "./common";
import { displayName } from "./team";

const TYPE_LABEL: Record<string, string> = { trade: "Trade", waiver: "Waiver claim", free_agent: "Free agent", commissioner: "Commissioner move" };

/** "A", "A and B", "A, B and C". */
function list(items: string[]): string {
  return items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/**
 * The league's transaction log for its season: every completed trade, waiver claim, free-agent move
 * and commissioner move, newest first, each with its date and who got and gave what. An unknown type
 * is listed under its raw name, never dropped.
 */
export function renderTransactions(m: LeagueModel, txs: readonly Transaction[], players: Readonly<Record<string, Player>>, links: Links): Rendered {
  const name = (rosterId: number) => m.teams.find((t) => t.rosterId === rosterId)?.name ?? `Team ${rosterId}`;
  const team = (rosterId: number) => links.body(teamRef(m.id, rosterId), name(rosterId));
  const player = (id: string) => links.body(playerRef(id), displayName(id, players));
  const done = completedTransactions(txs)
    .map((tx, i) => ({ tx, i }))
    // Newest first; Sleeper's order breaks ties.
    .sort((a, b) => (b.tx.created ?? 0) - (a.tx.created ?? 0) || a.i - b.i)
    .map(({ tx }) => tx);

  const lines = [[`**Transactions**`, links.body(leagueRef(m.id), m.name), m.season ? `${m.season} season` : ""].filter(Boolean).join(" · "), ""];
  if (done.length === 0) lines.push("No completed transactions yet.");
  else lines.push("Newest first. Dates are US Eastern time.", "");
  for (const tx of done) lines.push(`- ${entry(tx, team, player, name)}`);

  return {
    properties: {
      sleeper_type: "transactions",
      sleeper_id: m.id,
      sleeper_league: links.prop(leagueRef(m.id), m.name),
      sleeper_season: seasonProperty(m.season),
      sleeper_count: done.length,
    },
    body: lines.join("\n"),
  };
}

function entry(tx: Transaction, team: (r: number) => string, player: (id: string) => string, name: (r: number) => string): string {
  const type = tx.type ?? "";
  const label = TYPE_LABEL[type] ?? (type || "Unknown type");
  const date = easternDate(tx.created);
  const adds = Object.entries(tx.adds ?? {});
  const drops = Object.entries(tx.drops ?? {});
  const picks = tx.draft_picks ?? [];
  const budget = budgetTransfers(tx);
  const bid = waiverBid(tx);

  // Every team involved, in Sleeper's order, then any others the moves name.
  const rosters: number[] = [];
  const involve = (r: unknown) => { if (typeof r === "number" && !rosters.includes(r)) rosters.push(r); };
  for (const r of tx.roster_ids ?? []) involve(r);
  for (const [, r] of [...adds, ...drops]) involve(r);
  for (const p of picks) involve(p.owner_id);
  for (const b of budget) involve(b.receiver);

  const added = new Set(adds.map(([id]) => id));
  const parts: string[] = [];
  for (const r of rosters) {
    const gets = [
      ...adds.filter(([, to]) => to === r).map(([id]) => player(id)),
      ...picks.filter((p) => p.owner_id === r).map((p) => draftPickLabel(p, name, team)),
      ...budget.filter((b) => b.receiver === r).map((b) => `$${b.amount} FAAB`),
    ];
    // In a trade, a player one team drops is usually one another team adds; only list true drops.
    const dropped = drops.filter(([id, from]) => from === r && !(type === "trade" && added.has(id))).map(([id]) => player(id));
    const doing: string[] = [];
    if (gets.length > 0) doing.push(`${type === "trade" ? "gets" : "adds"} ${list(gets)}${bid !== undefined && type === "waiver" ? ` ($${bid} bid)` : ""}`);
    if (dropped.length > 0) doing.push(`drops ${list(dropped)}`);
    if (doing.length > 0) parts.push(`${team(r)} ${doing.join(" and ")}`);
  }
  const text = parts.length > 0 ? parts.join("; ") : "no players, picks or FAAB moved";
  // A name such as "Omar Cooper Jr." already ends the sentence.
  return `**${[date, label].filter(Boolean).join(" · ")}:** ${text}${text.endsWith(".") ? "" : "."}`;
}
