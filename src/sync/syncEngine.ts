/**
 * One sync run, in the steps of PROPOSAL.md's "How a sync runs": fetch, index, decide, resolve every
 * file, render and write, report. Matchup and transaction notes arrive in milestone 6, season
 * rollover in milestone 7.
 */
import type { App } from "obsidian";
import type { TrackedLeague } from "../settingsData";
import { errorText } from "../sleeper/account";
import type { SleeperClient } from "../sleeper/client";
import { rosteredPlayers } from "../sleeper/derive";
import type { PlayerCache } from "../sleeper/playerCache";
import type { League, LeagueUser, NflState, Player, Roster } from "../sleeper/types";
import { NoteIndex, waitForMetadata } from "../vault/index";
import { bodyLink, cleanDisplay, linkMaker, propertyLink } from "../vault/links";
import { resolveNote, writeNote, type NoteToResolve } from "../vault/noteWriter";
import { leagueFolders, noteFolder } from "../vault/paths";
import { ensureBase } from "./base";
import { leagueModel, type Links, type NoteRef, type Rendered } from "./render/common";
import { renderLeague } from "./render/league";
import { renderPlayer, type Rostering } from "./render/player";
import { displayName, renderTeam } from "./render/team";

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
  /** Notes whose markers were deleted: their owned properties were updated, their text was not. */
  missingMarkers: string[];
  /** Other things the user should know, such as the base being created or notes skipped. */
  info: string[];
  state: NflState | null;
  leagues: FetchedLeague[];
}

export interface SyncContext {
  client: SleeperClient;
  app: App;
  players: PlayerCache;
  /** The notes folder setting. */
  folder: string;
  userId: string;
  leagues: readonly TrackedLeague[];
  /** How long to wait for Obsidian's metadata cache at startup (10 seconds). */
  waitMs?: number;
}

const emptyResult = (): SyncResult => ({ created: 0, updated: 0, unchanged: 0, duplicates: [], errors: [], missingMarkers: [], info: [], state: null, leagues: [] });

/** A whole sync: fetch every tracked league, then write the notes whose data arrived. */
export async function runSync(ctx: SyncContext): Promise<SyncResult> {
  const result = await fetchLeagues(ctx.client, ctx.leagues);
  await writeNotes(ctx, result);
  return result;
}

/** Step 2: `state/nfl` and each tracked league's settings, managers and rosters. */
export async function fetchLeagues(client: SleeperClient, tracked: readonly TrackedLeague[]): Promise<SyncResult> {
  const result = emptyResult();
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

interface Job {
  path: string;
  file: Awaited<ReturnType<typeof resolveNote>>["file"];
  created: boolean;
  render: (links: Links) => Rendered;
}

/**
 * Steps 3 to 6: index the vault, decide which notes have all their data ("Data each note needs"),
 * resolve every file before rendering any (so every link has a target), then render and write.
 */
async function writeNotes(ctx: SyncContext, result: SyncResult): Promise<void> {
  const { app } = ctx;
  const fetched = result.leagues;
  // Every tracked league's managers and rosters must arrive before any player note changes,
  // so no player is wrongly shown as dropped.
  const allArrived = fetched.length === ctx.leagues.length;

  const db = await ctx.players.get(ctx.client);
  let players: Record<string, Player> | null = null;
  if ("error" in db) result.errors.push(db.error);
  else {
    players = db.players;
    if (db.warning) result.errors.push(db.warning);
  }

  await waitForMetadata(app.metadataCache, ctx.waitMs);
  const index = new NoteIndex(app);
  result.duplicates = index.duplicates().map((d) => `${d.others.join(", ")} (the same ${d.type} as ${d.kept}, which is used)`);

  const models = fetched.map((f) => leagueModel(f.tracked.id, f.league, f.users, f.rosters, ctx.userId));
  const folders = leagueFolders(ctx.folder, models.map((m) => ({ id: m.id, name: m.name, season: m.season })), index.leagueFolderOwners());

  const jobs: Job[] = [];
  const resolve = async (note: NoteToResolve, render: Job["render"]) => {
    try {
      const { file, created } = await resolveNote(app, index, note);
      jobs.push({ path: file.path, file, created, render });
    } catch (e) {
      result.errors.push(`Couldn't create the ${note.type} note "${note.name}": ${errorText(e)}`);
    }
  };

  for (const m of models) {
    const folder = folders.get(m.id) ?? ctx.folder;
    await resolve({ type: "league", id: m.id, folder, name: m.name }, (links) => renderLeague(m, links));
  }
  if (players) {
    const db = players;
    for (const m of models) {
      const folder = noteFolder("team", ctx.folder, folders.get(m.id) ?? ctx.folder);
      for (const t of m.teams) await resolve({ type: "team", id: t.ref.id, folder, name: t.name }, (links) => renderTeam(m, t, db, links));
    }
    if (allArrived) {
      const rostering = new Map<string, Rostering[]>();
      for (const m of models) {
        for (const t of m.teams) {
          for (const id of rosteredPlayers(t.roster)) {
            rostering.set(id, [...(rostering.get(id) ?? []), { team: t.ref, teamName: t.name, league: m.ref, leagueName: m.name }]);
          }
        }
      }
      for (const list of rostering.values()) list.sort((a, b) => a.leagueName.localeCompare(b.leagueName) || a.league.id.localeCompare(b.league.id) || a.teamName.localeCompare(b.teamName));
      // Rostered players, and every existing player note (a dropped player's lists become empty).
      const ids = [...new Set([...rostering.keys(), ...index.ids("player")])].sort();
      const folder = noteFolder("player", ctx.folder, "");
      for (const id of ids) {
        const p = Object.prototype.hasOwnProperty.call(db, id) ? db[id] : {};
        await resolve({ type: "player", id, folder, name: displayName(id, db), position: p.position ?? undefined }, (links) => renderPlayer(id, p, rostering.get(id) ?? [], links));
      }
    } else {
      result.info.push("Player notes were not updated, because some leagues' data didn't arrive.");
    }
  } else {
    result.info.push("Team and player notes were not updated, because the player database didn't arrive.");
  }

  const lm = linkMaker(app);
  const linksFrom = (from: string): Links => {
    const target = (to: NoteRef) => index.get(to.type, to.id);
    return {
      prop: (to, display) => { const f = target(to); return f ? propertyLink(lm, f, from, display) : cleanDisplay(display); },
      body: (to, display) => { const f = target(to); return f ? bodyLink(lm, f, from, display) : cleanDisplay(display); },
    };
  };
  for (const job of jobs) {
    try {
      const r = job.render(linksFrom(job.path));
      const w = await writeNote(app, job.file, r.properties, r.body);
      if (w.missingMarkers) result.missingMarkers.push(job.path);
      if (job.created) result.created++;
      else if (w.changed) result.updated++;
      else result.unchanged++;
    } catch (e) {
      result.errors.push(`Couldn't write ${job.path}: ${errorText(e)}`);
    }
  }

  try {
    const base = await ensureBase(app, ctx.folder);
    if (base.created) result.info.push(`Created ${base.file.path} with the Standings, Players and Injuries views.`);
  } catch (e) {
    result.errors.push(`Couldn't create the base: ${errorText(e)}`);
  }
}

/** The one notice a sync shows: counts, then any duplicates and errors. */
export function syncNotice(r: SyncResult): string {
  const lines = [
    `Sleeper sync: ${r.created} created, ${r.updated} updated, ${r.unchanged} unchanged, ` +
      `${r.errors.length} ${r.errors.length === 1 ? "error" : "errors"}, ${r.duplicates.length} ${r.duplicates.length === 1 ? "duplicate" : "duplicates"}.`,
  ];
  for (const i of r.info) lines.push(i);
  if (r.missingMarkers.length > 0) lines.push("Markers deleted, so only properties were updated:", ...r.missingMarkers.map((p) => `• ${p}`));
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
