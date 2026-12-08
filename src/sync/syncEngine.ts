/**
 * One sync run, in the steps of PROPOSAL.md's "How a sync runs": fetch, index, decide, resolve every
 * file, render and write, report.
 */
import type { App } from "obsidian";
import type { TrackedLeague } from "../settingsData";
import { errorText } from "../sleeper/account";
import type { SleeperClient } from "../sleeper/client";
import { draftOrder, futurePicks, seasonDraftStarted, startedDrafts, type PickHolding, type StartedDraft } from "../sleeper/drafts";
import { rosteredPlayers } from "../sleeper/derive";
import type { PlayerCache } from "../sleeper/playerCache";
import { seasonNumber, weeksToSync } from "../sleeper/seasons";
import type { DraftSelection, League, LeagueUser, Matchup, NflState, Player, Roster, Transaction } from "../sleeper/types";
import { NoteIndex, waitForMetadata } from "../vault/index";
import { bodyLink, cleanDisplay, linkMaker, propertyLink } from "../vault/links";
import { resolveNote, writeNote, type NoteToResolve } from "../vault/noteWriter";
import { leagueFolders, noteFolder, weekName } from "../vault/paths";
import { ensureBase } from "./base";
import { leagueModel, type LeagueModel, type Links, type NoteRef, type Rendered } from "./render/common";
import { draftPicksByPlayer, renderDraft, type PlayerDraftPick } from "./render/draft";
import { renderLeague } from "./render/league";
import { renderMatchup } from "./render/matchup";
import { renderPlayer, type Rostering } from "./render/player";
import { displayName, renderTeam } from "./render/team";
import { renderTransactions } from "./render/transactions";
import { applyRenewals, findRenewals, olderLeagues, type Renewal } from "./rollover";
import { matchupWeeksToFetch, transactionRounds } from "./weeks";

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
  /** Leagues renewed for a new season this sync: the settings track `to` in place of `from`. */
  renewals: Renewal[];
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

const emptyResult = (): SyncResult => ({ created: 0, updated: 0, unchanged: 0, duplicates: [], errors: [], missingMarkers: [], info: [], state: null, leagues: [], renewals: [] });

/** A whole sync: fetch every tracked league, then write the notes whose data arrived. */
export async function runSync(ctx: SyncContext): Promise<SyncResult> {
  const result = await fetchLeagues(ctx.client, ctx.leagues, ctx.userId);
  await writeNotes({ ...ctx, leagues: applyRenewals(ctx.leagues, result.renewals) }, result);
  return result;
}

/**
 * Step 2: `state/nfl`, season rollover (when `userId` is given), then each tracked league's settings,
 * managers and rosters.
 */
export async function fetchLeagues(client: SleeperClient, tracked: readonly TrackedLeague[], userId?: string): Promise<SyncResult> {
  const result = emptyResult();
  const state = await client.getState().then(
    (s) => { if (!s) result.errors.push("Season and week: Sleeper sent nothing."); return s; },
    (e) => { result.errors.push(`Season and week: ${errorText(e)}`); return null; },
  );
  result.state = state;
  if (state && userId) result.renewals = await rollOver(client, userId, seasonNumber(state.league_season), tracked, result);
  const leagues = await Promise.all(applyRenewals(tracked, result.renewals).map((t) => fetchLeague(client, t, result.errors)));
  result.leagues = leagues.filter((l): l is FetchedLeague => l !== null);
  return result;
}

const seasonLabel = (t: TrackedLeague) => `${t.name}${t.season ? ` (${t.season})` : ""}`;

/**
 * Looks for next season's league of every tracked league from an older season. A league that isn't
 * in the user's own leagues list (one added by ID) can't be followed, so the notice says what to do.
 */
async function rollOver(client: SleeperClient, userId: string, leagueSeason: number, tracked: readonly TrackedLeague[], result: SyncResult): Promise<Renewal[]> {
  const older = olderLeagues(tracked, leagueSeason);
  if (older.length === 0) return [];
  let renewals: Renewal[];
  try {
    renewals = findRenewals(older, await client.getUserLeagues(userId, leagueSeason));
  } catch (e) {
    result.errors.push(`New season: couldn't look for ${leagueSeason} leagues: ${errorText(e)}`);
    return [];
  }
  for (const r of renewals) result.info.push(`${seasonLabel(r.from)} was renewed for ${r.to.season || leagueSeason}: now syncing ${seasonLabel(r.to)}. The old season's notes stay as they are.`);

  // Of the rest, the ones missing from the user's own list for their season were added by ID.
  const waiting = older.filter((t) => !renewals.some((r) => r.from.id === t.id));
  const seasons = [...new Set(waiting.map((t) => seasonNumber(t.season)))];
  await Promise.all(seasons.map(async (season) => {
    let mine: Set<string>;
    try {
      mine = new Set((await client.getUserLeagues(userId, season)).map((l) => l.league_id ?? ""));
    } catch (e) {
      result.errors.push(`New season: couldn't read your ${season} leagues: ${errorText(e)}`);
      return;
    }
    for (const t of waiting) {
      if (seasonNumber(t.season) === season && !mine.has(t.id)) {
        result.info.push(`${seasonLabel(t)} isn't in your Sleeper leagues, so its ${leagueSeason} season can't be found automatically. Once it's renewed, add the new league by ID or link in settings.`);
      }
    }
  }));
  return renewals;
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
  const label = seasonLabel(t);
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

/** A league's game data from this sync: the matchups of each week fetched, and its transactions if every round arrived. */
interface GameData {
  matchups: Map<number, Matchup[]>;
  transactions: Transaction[] | null;
}

/**
 * Matchups for the weeks that need them, and every round of transactions, for one league.
 * A failed week only loses that week's note; a failed round loses the transactions note.
 */
async function fetchGameData(client: SleeperClient, m: LeagueModel, weeks: readonly number[], hasNote: (week: number) => boolean, label: string, errors: string[]): Promise<GameData> {
  const matchups = new Map<number, Matchup[]>();
  const rounds = transactionRounds(weeks);
  const byRound: (Transaction[] | null)[] = rounds.map(() => null);
  await Promise.all([
    ...matchupWeeksToFetch(weeks, hasNote).map((w) =>
      client.getMatchups(m.id, w).then(
        (list) => { matchups.set(w, list); },
        (e) => { errors.push(`${label}: week ${w} matchups: ${errorText(e)}`); },
      )),
    ...rounds.map((r, i) =>
      client.getTransactions(m.id, r).then(
        (list) => { byRound[i] = list; },
        (e) => { errors.push(`${label}: week ${r} transactions: ${errorText(e)}`); },
      )),
  ]);
  // Every round must arrive, in round order, so the note never loses entries or reorders them.
  const transactions = byRound.every((r) => r !== null) ? byRound.flat() : null;
  return { matchups, transactions };
}

/** A league's started drafts and their picks in order (null for a draft whose picks failed), and its traded picks. */
interface LeagueDrafts {
  drafts: { started: StartedDraft; picks: DraftSelection[] | null }[];
  /** The drafts list and every started draft's picks arrived. */
  complete: boolean;
  /** The league's future picks and their owners, or null if the drafts list or traded picks failed. */
  futurePicks: PickHolding[] | null;
}

/** The league's drafts list, then the picks of each draft that has started; and its traded picks. */
async function fetchDrafts(client: SleeperClient, league: League, leagueId: string, rosterIds: number[], label: string, errors: string[]): Promise<LeagueDrafts> {
  const [list, traded] = await Promise.all([
    client.getDrafts(leagueId).catch((e: unknown) => { errors.push(`${label}: drafts: ${errorText(e)}`); return null; }),
    client.getTradedPicks(leagueId).catch((e: unknown) => { errors.push(`${label}: traded picks: ${errorText(e)}`); return null; }),
  ]);
  if (!list) return { drafts: [], complete: false, futurePicks: null };
  const started = startedDrafts(list);
  const future = traded ? futurePicks(league, rosterIds, traded, seasonDraftStarted(list, league.season)) : null;
  const drafts = await Promise.all(started.map((s) => client.getDraftPicks(s.id).then(
    (list) => ({ started: s, picks: draftOrder(list) }),
    (e) => { errors.push(`${label}: ${s.noteName.toLowerCase()} picks: ${errorText(e)}`); return { started: s, picks: null }; },
  )));
  return { drafts, complete: drafts.every((d) => d.picks !== null), futurePicks: future };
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

  // Matchups and transactions, once the index says which weeks already have a note.
  const state = result.state;
  const games = new Map<string, GameData>();
  if (state) {
    await Promise.all(fetched.map(async (f, i) => {
      const m = models[i];
      const weeks = weeksToSync(f.league.season ?? f.tracked.season, state, f.league.settings);
      const label = seasonLabel(f.tracked);
      games.set(m.id, await fetchGameData(ctx.client, m, weeks, (w) => index.get("matchup", `${m.id}:${w}`) !== undefined, label, result.errors));
    }));
  } else if (models.length > 0) {
    result.info.push("Matchup and transaction notes were not updated, because the season and week didn't arrive.");
  }
  // In the same order as `models`.
  const drafts = await Promise.all(fetched.map((f, i) => fetchDrafts(ctx.client, f.league, models[i].id, models[i].teams.map((t) => t.rosterId), seasonLabel(f.tracked), result.errors)));
  const draftsArrived = drafts.every((d) => d.complete);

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
  for (const m of models) {
    const g = games.get(m.id);
    if (!g) continue;
    const leagueFolder = folders.get(m.id) ?? ctx.folder;
    const folder = noteFolder("matchup", ctx.folder, leagueFolder);
    for (const [week, list] of [...g.matchups].sort((a, b) => a[0] - b[0])) {
      await resolve({ type: "matchup", id: `${m.id}:${week}`, folder, name: weekName(week) }, (links) => renderMatchup(m, week, list, links));
    }
    const txs = g.transactions;
    if (txs && players) {
      const db = players;
      await resolve({ type: "transactions", id: m.id, folder: noteFolder("transactions", ctx.folder, leagueFolder), name: "Transactions" }, (links) => renderTransactions(m, txs, db, links));
    }
  }
  if (players) {
    const db = players;
    for (const [i, m] of models.entries()) {
      // Team notes show the league's future picks, so they wait for its drafts list and traded picks.
      const picks = drafts[i].futurePicks;
      if (!picks) {
        result.info.push(`${m.name}: team notes were not updated, because its draft picks didn't arrive.`);
        continue;
      }
      const folder = noteFolder("team", ctx.folder, folders.get(m.id) ?? ctx.folder);
      for (const t of m.teams) await resolve({ type: "team", id: t.ref.id, folder, name: t.name }, (links) => renderTeam(m, t, db, links, picks));
    }
    const drafted = new Map<string, PlayerDraftPick[]>();
    for (const [i, m] of models.entries()) {
      const folder = noteFolder("draft", ctx.folder, folders.get(m.id) ?? ctx.folder);
      for (const { started, picks } of drafts[i].drafts) {
        if (!picks) continue;
        await resolve({ type: "draft", id: started.id, folder, name: started.noteName }, (links) => renderDraft(m, started, picks, db, links));
        for (const [id, list] of draftPicksByPlayer(m, started, picks)) drafted.set(id, [...(drafted.get(id) ?? []), ...list]);
      }
    }
    for (const list of drafted.values()) list.sort((a, b) => a.season - b.season || a.leagueName.localeCompare(b.leagueName) || a.draft.id.localeCompare(b.draft.id) || a.pickNo - b.pickNo);
    if (allArrived && draftsArrived) {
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
        await resolve({ type: "player", id, folder, name: displayName(id, db), position: p.position ?? undefined }, (links) => renderPlayer(id, p, rostering.get(id) ?? [], links, drafted.get(id) ?? []));
      }
    } else {
      result.info.push("Player notes were not updated, because some leagues' data didn't arrive.");
    }
  } else {
    result.info.push("Team, player and transaction notes were not updated, because the player database didn't arrive.");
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
