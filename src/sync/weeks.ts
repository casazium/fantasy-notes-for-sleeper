/**
 * Which weeks of matchups and rounds of transactions a sync fetches for a league (pure).
 * PROPOSAL.md, feature 6: every week in range gets a note, weeks before the previous one are written
 * once (and again if their note was deleted), and the current and previous weeks are refreshed on
 * every sync so stat corrections arrive.
 */

/** The weeks whose matchups to fetch: the last two weeks in range, and any week without a note. */
export function matchupWeeksToFetch(inRange: readonly number[], hasNote: (week: number) => boolean): number[] {
  const refresh = new Set(inRange.slice(-2));
  return inRange.filter((w) => refresh.has(w) || !hasNote(w));
}

/**
 * The transaction rounds to fetch. `round` is the week, and the season's note is rebuilt from every
 * week in range each time. Before week 1 (a league that hasn't started) round 1 is fetched, so trades
 * made before the season are listed; which round Sleeper files them under is still to be confirmed
 * live (see AGENTS.md).
 */
export function transactionRounds(inRange: readonly number[]): number[] {
  return inRange.length > 0 ? [...inRange] : [1];
}
