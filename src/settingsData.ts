/**
 * What the plugin saves in data.json, and reading it back safely. Pure, so the unit tests cover it;
 * the settings tab that edits it is in settings.ts.
 */

/** A league chosen in the picker or added by ID. `name` and `season` are for display only. */
export interface TrackedLeague {
  id: string;
  name: string;
  season: string;
}

export interface Settings {
  /** The username that was last checked, and the user it resolved to. Both empty until Check succeeds. */
  username: string;
  userId: string;
  /** Where new notes go. Existing notes are found by ID wherever they are. */
  folder: string;
  leagues: TrackedLeague[];
  /** When the last sync finished (ms since 1970), or null before the first one. */
  lastSync: number | null;
}

export const DEFAULT_FOLDER = "Sleeper";

export function defaultSettings(): Settings {
  return { username: "", userId: "", folder: DEFAULT_FOLDER, leagues: [], lastSync: null };
}

const str = (x: unknown): string => (typeof x === "string" ? x : "");

/**
 * Settings from whatever data.json holds: missing or wrong-typed values become their defaults, and a
 * league without an ID, or a repeated one, is dropped.
 */
export function readSettings(data: unknown): Settings {
  const d = (typeof data === "object" && data !== null ? data : {}) as Record<string, unknown>;
  const s = defaultSettings();
  s.username = str(d.username);
  s.userId = str(d.userId);
  s.folder = cleanFolder(str(d.folder));
  s.lastSync = typeof d.lastSync === "number" && Number.isFinite(d.lastSync) ? d.lastSync : null;
  const seen = new Set<string>();
  for (const l of Array.isArray(d.leagues) ? (d.leagues as unknown[]) : []) {
    if (typeof l !== "object" || l === null) continue;
    const r = l as Record<string, unknown>;
    const id = str(r.id);
    if (!/^\d+$/.test(id) || seen.has(id)) continue;
    seen.add(id);
    s.leagues.push({ id, name: str(r.name) || `League ${id}`, season: str(r.season) });
  }
  return s;
}

/** The notes folder as typed: slashes tidied, and the default when it's empty. */
export function cleanFolder(text: string): string {
  const f = text.trim().replace(/\\/g, "/").replace(/\/+/g, "/").replace(/^\/|\/$/g, "").trim();
  return f || DEFAULT_FOLDER;
}

/** The last sync time for the settings tab and status bar, in the device's own time zone. */
export function formatSyncTime(ms: number | null, locale?: string): string {
  if (ms === null) return "Never";
  return new Date(ms).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });
}
