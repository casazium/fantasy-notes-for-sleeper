/**
 * The map from (`sleeper_type`, `sleeper_id`) to file, built once per sync from the frontmatter of
 * every markdown file. Notes are found by these two properties only, never by name or path, so a note
 * the user moved or renamed is still found. When two files share a key, the one created first wins
 * and the others are reported and never written.
 */
import type { App, TFile } from "obsidian";
import type { NoteType } from "./paths";

export const NOTE_TYPES: readonly NoteType[] = ["league", "team", "player", "matchup", "transactions", "draft"];

export interface Duplicate {
  type: NoteType;
  id: string;
  /** The file that is used. */
  kept: string;
  /** The other files with the same type and ID, left alone. */
  others: string[];
}

type IndexApp = { vault: Pick<App["vault"], "getMarkdownFiles" | "getFiles">; metadataCache: Pick<App["metadataCache"], "getFileCache"> };

const key = (type: string, id: string) => `${type}\u0000${id}`;

/** A frontmatter value as a `sleeper_id`: a string, or a number someone typed without quotes. */
function idOf(v: unknown): string | null {
  if (typeof v === "string" && v.trim()) return v.trim();
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  return null;
}

export class NoteIndex {
  private readonly byKey = new Map<string, TFile>();
  private readonly dupes = new Map<string, Duplicate>();
  /** Every file and folder path in the vault, lowercased, so a new note never collides with one on a case-insensitive disk. */
  private readonly taken = new Set<string>();

  constructor(app: IndexApp) {
    const found = new Map<string, TFile[]>();
    for (const file of app.vault.getMarkdownFiles()) {
      const fm: Record<string, unknown> | undefined = app.metadataCache.getFileCache(file)?.frontmatter;
      const type = fm?.sleeper_type;
      const id = idOf(fm?.sleeper_id);
      if (typeof type !== "string" || !(NOTE_TYPES as readonly string[]).includes(type) || id === null) continue;
      const k = key(type, id);
      found.set(k, [...(found.get(k) ?? []), file]);
    }
    for (const [k, files] of found) {
      files.sort((a, b) => a.stat.ctime - b.stat.ctime || a.path.localeCompare(b.path));
      this.byKey.set(k, files[0]);
      if (files.length > 1) {
        const [type, id] = k.split("\u0000");
        this.dupes.set(k, { type: type as NoteType, id, kept: files[0].path, others: files.slice(1).map((f) => f.path) });
      }
    }
    for (const f of app.vault.getFiles()) this.markTaken(f.path);
  }

  /** The note for this type and ID, or undefined if there is none yet. */
  get(type: NoteType, id: string): TFile | undefined {
    return this.byKey.get(key(type, id));
  }

  /** Records a note created during the sync, so the rest of the sync finds it. */
  add(type: NoteType, id: string, file: TFile): void {
    this.byKey.set(key(type, id), file);
    this.markTaken(file.path);
  }

  /** The IDs of every note of this type. */
  ids(type: NoteType): string[] {
    const prefix = key(type, "");
    return [...this.byKey.keys()].filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length));
  }

  duplicates(): Duplicate[] {
    return [...this.dupes.values()].sort((a, b) => a.kept.localeCompare(b.kept));
  }

  /** Whether a file or folder already has this path, ignoring case. */
  isTaken(path: string): boolean {
    return this.taken.has(path.toLowerCase());
  }

  markTaken(path: string): void {
    const parts = path.split("/");
    for (let i = 1; i <= parts.length; i++) this.taken.add(parts.slice(0, i).join("/").toLowerCase());
  }

  /**
   * League folders that already hold a league note, for `leagueFolders`: the folder of each league
   * note, mapped to its league ID.
   */
  leagueFolderOwners(): Map<string, string> {
    const out = new Map<string, string>();
    for (const [k, file] of this.byKey) {
      const [type, id] = k.split("\u0000");
      if (type !== "league") continue;
      const slash = file.path.lastIndexOf("/");
      out.set(slash < 0 ? "" : file.path.slice(0, slash), id);
    }
    return out;
  }
}

type ResolvedEvents = { on(name: "resolved", callback: () => unknown): unknown; offref(ref: unknown): void; initialized?: boolean };

/**
 * Waits until Obsidian's metadata cache has indexed the vault, so the index sees every note's
 * frontmatter: at once if it says it is done (`initialized`, not in the public API), else until its
 * next `resolved` event, and never longer than `timeoutMs`.
 */
export function waitForMetadata(cache: ResolvedEvents, timeoutMs = 10_000, setTimer: (fn: () => void, ms: number) => unknown = (fn, ms) => window.setTimeout(fn, ms)): Promise<void> {
  if (cache.initialized === true) return Promise.resolve();
  return new Promise((resolve) => {
    let ref: unknown = null;
    const done = () => {
      if (ref !== null) cache.offref(ref);
      ref = null;
      resolve();
    };
    ref = cache.on("resolved", done);
    setTimer(done, timeoutMs);
  });
}
