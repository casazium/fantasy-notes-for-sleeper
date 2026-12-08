/**
 * `Sleeper.base`: a ready-made Bases file over the generated notes, with the Standings, Players and
 * Injuries views in PROPOSAL.md's "Base views". It filters on `sleeper_type`, never on folder, so moved
 * notes still show. A sync creates it when it is missing and never changes it; "Recreate base"
 * writes a fresh one and keeps the old one as `Sleeper (old).base`, as Forecast Journal does.
 */
import type { App, TFile } from "obsidian";

export const BASE_NAME = "Sleeper.base";

export const BASE_FILE = `# Fantasy Notes for Sleeper: the generated notes, found by sleeper_type wherever they are.
# Edit freely: syncs never change this file. "Recreate base" writes a fresh one and keeps this as a copy.
formulas:
  team: link(file.path, team_name)
properties:
  file.name:
    displayName: Name
  formula.team:
    displayName: Team
  note.manager:
    displayName: Manager
  note.wins:
    displayName: W
  note.losses:
    displayName: L
  note.ties:
    displayName: T
  note.points_for:
    displayName: Points for
  note.points_against:
    displayName: Points against
  note.sleeper_rank:
    displayName: Rank
  note.sleeper_league:
    displayName: League
  note.sleeper_position:
    displayName: Position
  note.nfl_team:
    displayName: NFL team
  note.injury_status:
    displayName: Injury
  note.rostered_by:
    displayName: Rostered by
views:
  - type: table
    name: Standings
    filters:
      and:
        - 'sleeper_type == "team"'
    groupBy:
      property: sleeper_league
      direction: ASC
    order:
      - formula.team
      - manager
      - wins
      - losses
      - ties
      - points_for
      - points_against
      - sleeper_rank
    sort:
      - property: sleeper_rank
        direction: ASC
  - type: table
    name: Players
    filters:
      and:
        - 'sleeper_type == "player"'
        - '!rostered_by.isEmpty()'
    groupBy:
      property: sleeper_position
      direction: ASC
    order:
      - file.name
      - sleeper_position
      - nfl_team
      - injury_status
      - rostered_by
    sort:
      - property: file.name
        direction: ASC
  - type: table
    name: Injuries
    filters:
      and:
        - 'sleeper_type == "player"'
        - '!rostered_by.isEmpty()'
        - '!injury_status.isEmpty()'
    groupBy:
      property: injury_status
      direction: ASC
    order:
      - file.name
      - sleeper_position
      - nfl_team
      - injury_status
      - rostered_by
    sort:
      - property: file.name
        direction: ASC
`;

type BaseApp = {
  vault: Pick<App["vault"], "getAbstractFileByPath" | "create" | "createFolder">;
  fileManager: Pick<App["fileManager"], "renameFile">;
};

const join = (dir: string, name: string) => (dir ? `${dir}/${name}` : name);

function isFile(x: unknown): x is TFile {
  return typeof x === "object" && x !== null && "extension" in x;
}

/** The notes folder's base: created if it isn't there, never overwritten. */
export async function ensureBase(app: BaseApp, folder: string): Promise<{ file: TFile; created: boolean }> {
  const path = join(folder, BASE_NAME);
  const existing = app.vault.getAbstractFileByPath(path);
  if (isFile(existing)) return { file: existing, created: false };
  if (existing) throw new Error(`${path} exists and isn't a file`);
  const parts = folder.split("/").filter(Boolean);
  for (let i = 1; i <= parts.length; i++) {
    const dir = parts.slice(0, i).join("/");
    if (!app.vault.getAbstractFileByPath(dir)) await app.vault.createFolder(dir);
  }
  return { file: await app.vault.create(path, BASE_FILE), created: true };
}

/** A fresh base, with the old one kept as `Sleeper (old).base` (or `(old 2)`, and so on). */
export async function recreateBase(app: BaseApp, folder: string): Promise<{ file: TFile; kept?: string }> {
  const existing = app.vault.getAbstractFileByPath(join(folder, BASE_NAME));
  if (existing && !isFile(existing)) throw new Error(`${join(folder, BASE_NAME)} exists and isn't a file`);
  let kept: string | undefined;
  if (existing) {
    for (let i = 1; !kept; i++) {
      const p = join(folder, `Sleeper (old${i > 1 ? ` ${i}` : ""}).base`);
      if (!app.vault.getAbstractFileByPath(p)) kept = p;
    }
    await app.fileManager.renameFile(existing, kept);
  }
  const { file } = await ensureBase(app, folder);
  return kept ? { file, kept } : { file };
}
