import { requestUrl } from "obsidian";
import type { Draft, DraftPick, DraftSelection, League, LeagueUser, Matchup, NflState, Player, Roster, SleeperUser, Transaction } from "./types";

/** The only host the plugin calls. */
export const SLEEPER_API = "https://api.sleeper.app/v1";

/** A request that failed: `status` is the HTTP status, or 0 when Sleeper couldn't be reached. */
export class SleeperError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "SleeperError";
    this.status = status;
  }
}

export interface ClientOptions {
  /** Requests in flight at once. Sleeper asks for fewer than 1,000 calls a minute. */
  concurrency?: number;
  /** Retries after a 429, a 5xx or a network error, waiting `baseDelayMs`, then twice that, and so on. */
  retries?: number;
  baseDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

const retryable = (status: number) => status === 429 || status >= 500;

/**
 * Typed wrappers for the Sleeper endpoints in PROPOSAL.md. Every request goes through Obsidian's
 * `requestUrl` (no CORS limits, works on mobile), at most `concurrency` at a time, and is retried on
 * 429, 5xx and network errors. Lookups that can name something that doesn't exist (a user, a league)
 * return null instead of throwing.
 */
export class SleeperClient {
  private readonly concurrency: number;
  private readonly retries: number;
  private readonly baseDelayMs: number;
  private readonly sleep: (ms: number) => Promise<void>;
  private active = 0;
  private readonly queue: (() => void)[] = [];

  constructor(options: ClientOptions = {}) {
    this.concurrency = Math.max(1, options.concurrency ?? 4);
    this.retries = Math.max(0, options.retries ?? 3);
    this.baseDelayMs = options.baseDelayMs ?? 1000;
    this.sleep = options.sleep ?? defaultSleep;
  }

  getState(): Promise<NflState | null> {
    return this.get<NflState>("/state/nfl");
  }

  /** The user with this username, or null if there is none. */
  getUser(username: string): Promise<SleeperUser | null> {
    return this.get<SleeperUser>(`/user/${encodeURIComponent(username.trim())}`, true);
  }

  getUserLeagues(userId: string, season: number | string): Promise<League[]> {
    return this.list<League>(`/user/${encodeURIComponent(userId)}/leagues/nfl/${encodeURIComponent(String(season))}`);
  }

  /** The league with this ID, or null if there is none. */
  getLeague(leagueId: string): Promise<League | null> {
    return this.get<League>(`/league/${encodeURIComponent(leagueId)}`, true);
  }

  getRosters(leagueId: string): Promise<Roster[]> {
    return this.list<Roster>(`/league/${encodeURIComponent(leagueId)}/rosters`);
  }

  getLeagueUsers(leagueId: string): Promise<LeagueUser[]> {
    return this.list<LeagueUser>(`/league/${encodeURIComponent(leagueId)}/users`);
  }

  getMatchups(leagueId: string, week: number): Promise<Matchup[]> {
    return this.list<Matchup>(`/league/${encodeURIComponent(leagueId)}/matchups/${week}`);
  }

  /** `round` is the week. */
  getTransactions(leagueId: string, round: number): Promise<Transaction[]> {
    return this.list<Transaction>(`/league/${encodeURIComponent(leagueId)}/transactions/${round}`);
  }

  /** The league's drafts, most recent first. A dynasty league can have more than one. */
  getDrafts(leagueId: string): Promise<Draft[]> {
    return this.list<Draft>(`/league/${encodeURIComponent(leagueId)}/drafts`);
  }

  /** The picks made so far in a draft. */
  getDraftPicks(draftId: string): Promise<DraftSelection[]> {
    return this.list<DraftSelection>(`/draft/${encodeURIComponent(draftId)}/picks`);
  }

  /** Every pick, current or future, that changed hands in the league. */
  getTradedPicks(leagueId: string): Promise<DraftPick[]> {
    return this.list<DraftPick>(`/league/${encodeURIComponent(leagueId)}/traded_picks`);
  }

  /** Every NFL player, keyed by player ID: a large response, so callers cache it. */
  async getPlayers(): Promise<Record<string, Player>> {
    const body = await this.request("/players/nfl");
    return isRecord(body) ? (body as Record<string, Player>) : {};
  }

  private async get<T>(path: string, notFoundIsNull = false): Promise<T | null> {
    const body = await this.request(path, notFoundIsNull);
    return isRecord(body) ? (body as T) : null;
  }

  private async list<T>(path: string): Promise<T[]> {
    const body = await this.request(path);
    return Array.isArray(body) ? (body.filter(isRecord) as T[]) : [];
  }

  /** The parsed body, or null for a 404 when `notFoundIsNull`. Throws SleeperError otherwise. */
  private async request(path: string, notFoundIsNull = false): Promise<unknown> {
    await this.acquire();
    try {
      for (let attempt = 0; ; attempt++) {
        let status: number;
        let body: unknown = null;
        try {
          const response = await requestUrl({ url: SLEEPER_API + path, method: "GET", throw: false });
          status = response.status;
          if (status >= 200 && status < 300) {
            try { body = response.json as unknown; } catch { throw new SleeperError(`Sleeper sent a response that isn't JSON (${path})`, status); }
            return body;
          }
        } catch (e) {
          if (e instanceof SleeperError) throw e;
          status = 0;
        }
        if (status === 404 && notFoundIsNull) return null;
        if (!(status === 0 || retryable(status)) || attempt >= this.retries) {
          throw new SleeperError(status === 0 ? `Couldn't reach Sleeper (${path})` : `Sleeper returned ${status} (${path})`, status);
        }
        await this.sleep(this.baseDelayMs * 2 ** attempt);
      }
    } finally {
      this.release();
    }
  }

  private acquire(): Promise<void> {
    if (this.active < this.concurrency) {
      this.active++;
      return Promise.resolve();
    }
    return new Promise((resolve) => this.queue.push(resolve));
  }

  /** Hands the slot straight to the next waiting request, if any. */
  private release(): void {
    const next = this.queue.shift();
    if (next) next();
    else this.active--;
  }
}

function isRecord(x: unknown): x is Record<string, unknown> {
  return typeof x === "object" && x !== null && !Array.isArray(x);
}
