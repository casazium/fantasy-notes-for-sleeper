/**
 * The NFL player database (`/players/nfl`, about 15 MB), trimmed to the five fields the plugin uses
 * and kept in its own JSON file in the plugin's folder (never in data.json). It is fetched at most
 * once every 24 hours.
 */
import type { SleeperClient } from "./client";
import { errorText } from "./account";
import type { Player } from "./types";

export const PLAYER_CACHE_MS = 24 * 60 * 60 * 1000;

/** Where the cache file lives: the plugin's folder, through the vault adapter. */
export interface PlayerStore {
  read(): Promise<string | null>;
  write(text: string): Promise<void>;
}

export interface CachedPlayers {
  /** When the players were fetched (ms since 1970). */
  fetchedAt: number;
  players: Record<string, Player>;
}

const FIELDS = ["first_name", "last_name", "position", "team", "injury_status"] as const;

/** Each player with only the fields the plugin uses, and only those with a value. */
export function trimPlayers(all: Record<string, Player>): Record<string, Player> {
  const out: Record<string, Player> = {};
  for (const [id, p] of Object.entries(all)) {
    if (typeof p !== "object" || p === null) continue;
    const t: Player = {};
    for (const f of FIELDS) {
      const v = p[f];
      if (typeof v === "string" && v !== "") t[f] = v;
    }
    out[id] = t;
  }
  return out;
}

function parse(text: string | null): CachedPlayers | null {
  if (!text) return null;
  try {
    const d = JSON.parse(text) as Partial<CachedPlayers>;
    if (typeof d.fetchedAt !== "number" || typeof d.players !== "object" || d.players === null) return null;
    return { fetchedAt: d.fetchedAt, players: d.players };
  } catch {
    return null;
  }
}

export type PlayersResult =
  | { players: Record<string, Player>; fetchedAt: number; refreshed: boolean; warning?: string }
  | { error: string };

export class PlayerCache {
  private readonly store: PlayerStore;
  private readonly now: () => number;
  private memory: CachedPlayers | null = null;
  private loaded = false;

  constructor(store: PlayerStore, now: () => number = Date.now) {
    this.store = store;
    this.now = now;
  }

  /**
   * The players: the cached copy if it is less than 24 hours old, else a fresh one. If the refresh
   * fails, an older copy is used with a warning; with no copy at all it is an error.
   */
  async get(client: SleeperClient): Promise<PlayersResult> {
    if (!this.loaded) {
      this.memory = parse(await this.store.read().catch(() => null));
      this.loaded = true;
    }
    const cached = this.memory;
    const age = cached ? this.now() - cached.fetchedAt : Infinity;
    if (cached && age >= 0 && age < PLAYER_CACHE_MS) return { players: cached.players, fetchedAt: cached.fetchedAt, refreshed: false };
    let problem: string;
    try {
      const players = trimPlayers(await client.getPlayers());
      if (Object.keys(players).length > 0) {
        this.memory = { fetchedAt: this.now(), players };
        let warning: string | undefined;
        await this.store.write(JSON.stringify(this.memory)).catch((e: unknown) => { warning = `Player database: couldn't save the copy (${errorText(e)}).`; });
        return { players, fetchedAt: this.memory.fetchedAt, refreshed: true, ...(warning ? { warning } : {}) };
      }
      problem = "Sleeper sent an empty player list.";
    } catch (e) {
      problem = errorText(e);
    }
    if (cached) return { players: cached.players, fetchedAt: cached.fetchedAt, refreshed: false, warning: `Player database: couldn't refresh it, so an older copy was used. ${problem}` };
    return { error: `Player database: ${problem}` };
  }
}
