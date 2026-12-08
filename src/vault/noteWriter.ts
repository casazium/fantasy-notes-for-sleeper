/**
 * Creating notes and writing them only when something changed. The writer owns two things in a
 * note: the properties it is given and the text between the markers. Every other property, tag and
 * line belongs to the user and is never touched.
 */
import type { App, TFile } from "obsidian";
import type { NoteIndex } from "./index";
import { candidatePaths, type NoteType } from "./paths";
import { replaceRegion, skeleton } from "./sections";

type WriterApp = {
  vault: Pick<App["vault"], "read" | "process" | "create" | "createFolder" | "getAbstractFileByPath">;
  fileManager: Pick<App["fileManager"], "processFrontMatter">;
  metadataCache: Pick<App["metadataCache"], "getFileCache">;
};

/** A property value the plugin writes: text, a number, a list of text, or null for empty. */
export type PropertyValue = string | number | string[] | null;

export interface NoteToResolve {
  type: NoteType;
  id: string;
  /** The folder a new note goes in, and its name before sanitising. */
  folder: string;
  name: string;
  /** For players: the position, used for the first name to try when the default one is taken. */
  position?: string;
}

/**
 * The note for this type and ID: the one the index found, or a new one with the skeleton at the first
 * free path. Every note to render goes through here before any is rendered, so links always have a
 * target and a player in two leagues gets one note.
 */
export async function resolveNote(app: WriterApp, index: NoteIndex, note: NoteToResolve): Promise<{ file: TFile; created: boolean }> {
  const existing = index.get(note.type, note.id);
  if (existing) return { file: existing, created: false };
  const tries = candidatePaths(note.folder, note.type, note.id, note.name, note.position);
  let path = tries.find((p) => !index.isTaken(p));
  // Every name PROPOSAL.md gives is taken: number the last one.
  for (let n = 2; !path; n++) {
    const p = tries[tries.length - 1].replace(/\.md$/, ` ${n}.md`);
    if (!index.isTaken(p)) path = p;
  }
  await ensureFolder(app, index, note.folder);
  const file = await app.vault.create(path, skeleton(note.type, note.id));
  index.add(note.type, note.id, file);
  return { file, created: true };
}

async function ensureFolder(app: WriterApp, index: NoteIndex, folder: string): Promise<void> {
  const parts = folder.split("/").filter(Boolean);
  for (let i = 1; i <= parts.length; i++) {
    const path = parts.slice(0, i).join("/");
    if (app.vault.getAbstractFileByPath(path)) continue;
    await app.vault.createFolder(path);
    index.markTaken(path);
  }
}

export interface WriteResult {
  /** Whether the body or any owned property was written. */
  changed: boolean;
  /** The markers were missing, so the body was left alone (the properties were still updated). */
  missingMarkers: boolean;
}

/**
 * Writes a note's generated region and owned properties, each only if it differs: the body first with
 * `Vault.process`, then the properties with `FileManager.processFrontMatter`.
 */
export async function writeNote(app: WriterApp, file: TFile, properties: Record<string, PropertyValue>, body: string): Promise<WriteResult> {
  let changed = false;
  const text = await app.vault.read(file);
  const replaced = replaceRegion(text, body);
  const missingMarkers = replaced === null;
  if (replaced !== null && replaced !== text) {
    // Replace again inside process, on the text as it is at that moment.
    await app.vault.process(file, (data) => replaceRegion(data, body) ?? data);
    changed = true;
  }
  const current = (app.metadataCache.getFileCache(file)?.frontmatter ?? {}) as Record<string, unknown>;
  const stale = Object.entries(properties).filter(([k, v]) => !(k in current) || !sameValue(current[k], v));
  if (stale.length > 0) {
    await app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
      for (const [k, v] of stale) fm[k] = Array.isArray(v) ? [...v] : v;
    });
    changed = true;
  }
  return { changed, missingMarkers };
}

/** Whether a stored property already holds the value. Empty text and null are the same. */
export function sameValue(stored: unknown, value: PropertyValue): boolean {
  if (Array.isArray(value)) return Array.isArray(stored) && stored.length === value.length && value.every((v, i) => stored[i] === v);
  if (value === null || value === "") return stored === null || stored === undefined || stored === "";
  return stored === value;
}
