/**
 * Folder and file names for new notes, as PROPOSAL.md's "New file names" says. Pure. Existing notes
 * are never renamed or moved: these names are used only when a note is created.
 */

export type NoteType = "league" | "team" | "player" | "matchup" | "transactions" | "draft";

/**
 * A name made safe for a file or folder: the characters the file systems reject (`\ / : * ? " < > |`)
 * and the ones that break a link to the file (`# ^ [ ]`) are removed, runs of spaces become one, and
 * leading and trailing dots and spaces are trimmed. May be empty.
 */
export function sanitizeName(name: string): string {
  return name
    .replace(/\s+/g, " ")
    // eslint-disable-next-line no-control-regex -- control characters are not allowed in file names
    .replace(/[\\/:*?"<>|#^[\]\u0000-\u001f]/g, "")
    .replace(/ {2,}/g, " ")
    .replace(/^[\s.]+|[\s.]+$/g, "");
}

/** `<sleeper_type> <sleeper_id>` with `:` replaced by `-`: the name of a note whose own name sanitises to nothing. */
export function fallbackName(type: NoteType, id: string): string {
  return `${type} ${id.replace(/:/g, "-")}`;
}

/** The sanitised name, or the fallback when nothing is left. */
export function safeName(name: string, type: NoteType, id: string): string {
  return sanitizeName(name) || fallbackName(type, id);
}

const join = (...parts: string[]) => parts.filter((p) => p !== "").join("/");

/** Where a league's notes go: `<root>/<season>/<league>`, as chosen by `leagueFolders`. */
export interface LeagueFolder {
  id: string;
  name: string;
  season: string;
}

/**
 * The folder for each league's new notes. A league whose `<root>/<season>/<name>` folder already
 * belongs to another league (in the vault, or earlier in this list in ID order) gets
 * `<name> (<league_id>)` instead. `owners` maps folder paths, compared case-insensitively, to the
 * league whose league note is in them.
 */
export function leagueFolders(root: string, leagues: readonly LeagueFolder[], owners: ReadonlyMap<string, string>): Map<string, string> {
  const taken = new Map<string, string>();
  for (const [path, id] of owners) taken.set(path.toLowerCase(), id);
  const out = new Map<string, string>();
  for (const l of [...leagues].sort((a, b) => a.id.localeCompare(b.id))) {
    const name = safeName(l.name, "league", l.id);
    let folder = join(root, sanitizeName(l.season), name);
    const owner = taken.get(folder.toLowerCase());
    if (owner !== undefined && owner !== l.id) folder = join(root, sanitizeName(l.season), `${name} (${l.id})`);
    taken.set(folder.toLowerCase(), l.id);
    out.set(l.id, folder);
  }
  return out;
}

/** The two-digit week in a matchup note's name, `W01` to `W18`. */
export function weekName(week: number): string {
  return `W${String(week).padStart(2, "0")}`;
}

/**
 * The paths to try for a new note, in order: the default path, then the names PROPOSAL.md gives for
 * a clash (a player by position, then by player ID; any other note by its `sleeper_id`).
 */
export function candidatePaths(folder: string, type: NoteType, id: string, name: string, position?: string): string[] {
  const base = safeName(name, type, id);
  const alt = [`${base} (${id.replace(/:/g, "-")})`];
  if (type === "player") {
    const pos = sanitizeName(position ?? "");
    if (pos) alt.unshift(`${base} (${pos})`);
  }
  return [base, ...alt].map((n) => `${join(folder, n)}.md`);
}

/** The folder each note type goes in, inside the notes folder or its league's folder. */
export function noteFolder(type: NoteType, root: string, leagueFolder: string): string {
  switch (type) {
    case "player": return join(root, "Players");
    case "team": return join(leagueFolder, "Teams");
    case "matchup": return join(leagueFolder, "Matchups");
    default: return leagueFolder;
  }
}
