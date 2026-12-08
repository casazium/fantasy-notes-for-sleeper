/**
 * One sync run. For now (milestone 3) it fetches `state/nfl` and each tracked league's settings,
 * users and rosters, collects what failed, and writes no notes: the counts are all zero until the
 * note writer (milestone 4) and the renderers (milestones 5 and 6) arrive.
 */
import type { TrackedLeague } from "../settingsData";
import { errorText } from "../sleeper/account";
import type { SleeperClient } from "../sleeper/client";
import type { League, LeagueUser, NflState, Roster } from "../sleeper/types";

/** A tracked league whose settings, users and rosters all arrived. */
export interface FetchedLeague {
  tracked: TrackedLeague;
  league: League;
  users: LeagueUser[];
  rosters: Roster[];
}

export interface SyncResult {
  created: number;
  updated: number;
  unchanged: number;
  /** Notes found twice (same type and ID); only the oldest is written. */
  duplicates: string[];
  /** One line per failure. A failure never stops the rest of the sync. */
  errors: string[];
  state: NflState | null;
  leagues: FetchedLeague[];
}

export async function runSync(client: SleeperClient, tracked: readonly TrackedLeague[]): Promise<SyncResult> {
  const result: SyncResult = { created: 0, updated: 0, unchanged: 0, duplicates: [], errors: [], state: null, leagues: [] };
  const [state, ...leagues] = await Promise.all([
    client.getState().then(
      (s) => { if (!s) result.errors.push("Season and week: Sleeper sent nothing."); return s; },
      (e) => { result.errors.push(`Season and week: ${errorText(e)}`); return null; },
    ),
    ...tracked.map((t) => fetchLeague(client, t, result.errors)),
  ]);
  result.state = state;
  result.leagues = leagues.filter((l): l is FetchedLeague => l !== null);
  return result;
}

/** A league's settings, users and rosters, or null (with the reason in `errors`) if any of them failed. */
async function fetchLeague(client: SleeperClient, t: TrackedLeague, errors: string[]): Promise<FetchedLeague | null> {
  const failed: string[] = [];
  let missing = false;
  const attempt = <T>(what: string, p: Promise<T>) => p.catch((e: unknown) => { failed.push(`${what}: ${errorText(e)}`); return null; });
  const [league, users, rosters] = await Promise.all([
    client.getLeague(t.id).then(
      (l) => { if (!l) missing = true; return l; },
      (e: unknown) => { failed.push(`settings: ${errorText(e)}`); return null; },
    ),
    attempt("managers", client.getLeagueUsers(t.id)),
    attempt("rosters", client.getRosters(t.id)),
  ]);
  const label = `${t.name}${t.season ? ` (${t.season})` : ""}`;
  // A league that no longer exists also fails its users and rosters; one line says why.
  if (missing) {
    errors.push(`${label}: Sleeper has no league with this ID any more. Remove it in settings.`);
    return null;
  }
  if (!league || !users || !rosters) {
    for (const f of failed) errors.push(`${label}: ${f}`);
    return null;
  }
  return { tracked: t, league, users, rosters };
}

/** The one notice a sync shows: counts, then any duplicates and errors. */
export function syncNotice(r: SyncResult): string {
  const lines = [
    `Sleeper sync: ${r.created} created, ${r.updated} updated, ${r.unchanged} unchanged, ` +
      `${r.errors.length} ${r.errors.length === 1 ? "error" : "errors"}, ${r.duplicates.length} ${r.duplicates.length === 1 ? "duplicate" : "duplicates"}.`,
  ];
  if (r.duplicates.length > 0) lines.push("Duplicates (left alone):", ...r.duplicates.map((d) => `• ${d}`));
  if (r.errors.length > 0) lines.push("Errors:", ...r.errors.map((e) => `• ${e}`));
  return lines.join("\n");
}

/** Lets one sync run at a time. */
export class SyncLock {
  private running = false;

  get busy(): boolean {
    return this.running;
  }

  /** Runs `task` unless one is already running, in which case it returns false at once. */
  async run(task: () => Promise<void>): Promise<boolean> {
    if (this.running) return false;
    this.running = true;
    try {
      await task();
    } finally {
      this.running = false;
    }
    return true;
  }
}
