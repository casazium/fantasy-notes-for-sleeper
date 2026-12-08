/**
 * Season rollover, as PROPOSAL.md's "Lifecycle" says (pure). When `state/nfl` `league_season` is newer
 * than a tracked league's season, the user's leagues for `league_season` are searched for one whose
 * `previous_league_id` is the tracked league; that league replaces it in tracking. Until Sleeper
 * renews the league, the old one stays tracked.
 */
import type { TrackedLeague } from "../settingsData";
import { toTracked } from "../sleeper/account";
import { seasonNumber } from "../sleeper/seasons";
import type { League } from "../sleeper/types";

export interface Renewal {
  from: TrackedLeague;
  to: TrackedLeague;
}

/** The tracked leagues from a season before `leagueSeason`, which rollover looks for. */
export function olderLeagues(tracked: readonly TrackedLeague[], leagueSeason: number): TrackedLeague[] {
  if (!Number.isInteger(leagueSeason)) return [];
  return tracked.filter((t) => seasonNumber(t.season) < leagueSeason);
}

/** Each older league whose renewal is in `current` (the user's leagues for `league_season`). */
export function findRenewals(older: readonly TrackedLeague[], current: readonly League[]): Renewal[] {
  const renewals: Renewal[] = [];
  for (const from of older) {
    const next = current.find((l) => l.previous_league_id === from.id);
    const to = next ? toTracked(next) : null;
    if (to) renewals.push({ from, to });
  }
  return renewals;
}

/**
 * The tracked list with each renewed league replaced by its successor, in the same place. A successor
 * that is already tracked isn't added twice, and leagues the user added or removed meanwhile are kept
 * as they are.
 */
export function applyRenewals(leagues: readonly TrackedLeague[], renewals: readonly Renewal[]): TrackedLeague[] {
  const next = new Map(renewals.map((r) => [r.from.id, r.to]));
  const seen = new Set<string>();
  const out: TrackedLeague[] = [];
  for (const l of leagues) {
    const t = next.get(l.id) ?? l;
    if (seen.has(t.id)) continue;
    seen.add(t.id);
    out.push(t);
  }
  return out;
}
