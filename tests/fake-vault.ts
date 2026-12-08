/**
 * A stand-in for the parts of Obsidian's App the note writer and index use, built from note text, in
 * the spirit of Tasklines' tests/fake-vault.ts. Frontmatter is read and written with a small YAML
 * subset (scalars, quoted strings, block and inline lists), enough for the plugin's properties and
 * the user properties the tests add. `writes` counts every change to a file, so a test can check
 * that a second render writes nothing.
 */
import type { App, TFile } from "obsidian";

interface FakeFile { path: string; basename: string; extension: string; stat: { ctime: number; mtime: number; size: number }; content: string }

export class FakeVault {
  readonly files = new Map<string, FakeFile>();
  readonly folders = new Set<string>();
  /** Every write: create, process and processFrontMatter calls that changed a file. */
  writes: string[] = [];
  /** Body links as wikilinks (Obsidian's default) or as markdown links. */
  markdownLinks = false;
  private clock = 1000;

  /** Adds a note as the user would, with an optional creation time. */
  add(path: string, content: string, ctime?: number): TFile {
    if (this.find(path)) throw new Error(`exists: ${path}`);
    const f: FakeFile = { path, basename: base(path), extension: path.split(".").pop() ?? "", stat: { ctime: ctime ?? this.clock++, mtime: this.clock++, size: content.length }, content };
    this.files.set(path, f);
    const parts = path.split("/");
    for (let i = 1; i < parts.length; i++) this.folders.add(parts.slice(0, i).join("/"));
    return f as unknown as TFile;
  }

  /** Moves or renames a note as the user would; the TFile object stays the same. */
  move(from: string, to: string): void {
    const f = this.files.get(from);
    if (!f) throw new Error(`no file ${from}`);
    this.files.delete(from);
    f.path = to;
    f.basename = base(to);
    this.files.set(to, f);
  }

  /** Changes a note's text as the user would (not counted as a plugin write). */
  edit(path: string, fn: (text: string) => string): void {
    const f = this.files.get(path);
    if (!f) throw new Error(`no file ${path}`);
    f.content = fn(f.content);
  }

  text(path: string): string {
    const f = this.files.get(path);
    if (!f) throw new Error(`no file ${path}`);
    return f.content;
  }

  frontmatter(path: string): Record<string, unknown> | undefined {
    return parseFrontmatter(this.text(path));
  }

  private find(path: string): FakeFile | undefined {
    const lower = path.toLowerCase();
    return [...this.files.values()].find((f) => f.path.toLowerCase() === lower);
  }

  private write(f: FakeFile, content: string, what: string): void {
    if (content === f.content) return;
    f.content = content;
    f.stat.mtime = this.clock++;
    this.writes.push(`${what} ${f.path}`);
  }

  private markdownFiles(): FakeFile[] {
    return [...this.files.values()].filter((f) => f.extension === "md");
  }

  app(): App {
    const linktext = (file: TFile) => {
      const sameName = this.markdownFiles().filter((f) => f.basename.toLowerCase() === file.basename.toLowerCase());
      return sameName.length === 1 ? file.basename : file.path.replace(/\.md$/, "");
    };
    const app = {
      vault: {
        getMarkdownFiles: () => this.markdownFiles(),
        getFiles: () => [...this.files.values()],
        getAbstractFileByPath: (path: string) => this.files.get(path) ?? (this.folders.has(path) ? { path, children: [] } : null),
        read: async (file: TFile) => this.text(file.path),
        process: async (file: TFile, fn: (data: string) => string) => {
          const f = this.files.get(file.path);
          if (!f) throw new Error(`no file ${file.path}`);
          this.write(f, fn(f.content), "process");
          return f.content;
        },
        create: async (path: string, data: string) => {
          if (this.find(path)) throw new Error(`File already exists: ${path}`);
          const parent = path.split("/").slice(0, -1).join("/");
          if (parent && !this.folders.has(parent)) throw new Error(`no folder ${parent}`);
          const f = this.add(path, data);
          this.writes.push(`create ${path}`);
          return f;
        },
        createFolder: async (path: string) => {
          if (this.folders.has(path)) throw new Error(`Folder already exists: ${path}`);
          const parent = path.split("/").slice(0, -1).join("/");
          if (parent && !this.folders.has(parent)) throw new Error(`no folder ${parent}`);
          this.folders.add(path);
          return { path, children: [] };
        },
      },
      metadataCache: {
        initialized: true,
        on: () => ({}),
        offref: () => {},
        getFileCache: (file: TFile) => {
          const f = this.files.get(file.path);
          return f ? { frontmatter: parseFrontmatter(f.content) } : null;
        },
        fileToLinktext: (file: TFile) => linktext(file),
      },
      fileManager: {
        renameFile: async (file: TFile, to: string) => {
          if (this.find(to)) throw new Error(`exists: ${to}`);
          this.move(file.path, to);
          this.writes.push(`rename ${to}`);
        },
        processFrontMatter: async (file: TFile, fn: (fm: Record<string, unknown>) => void) => {
          const f = this.files.get(file.path);
          if (!f) throw new Error(`no file ${file.path}`);
          const fm = parseFrontmatter(f.content) ?? {};
          fn(fm);
          const body = f.content.replace(FRONTMATTER, "");
          this.write(f, `---\n${stringify(fm)}---\n${body}`, "frontmatter");
        },
        generateMarkdownLink: (file: TFile, _source: string, _sub?: string, alias?: string) =>
          this.markdownLinks ? `[${alias ?? file.basename}](${encodeURI(file.path)})` : `[[${linktext(file)}${alias ? `|${alias}` : ""}]]`,
      },
    };
    return app as unknown as App;
  }
}

const base = (path: string) => path.replace(/^.*\//, "").replace(/\.[^.]+$/, "");

const FRONTMATTER = /^---\n([\s\S]*?)\n?---\n?/;

function scalar(raw: string): unknown {
  const v = raw.trim();
  if (v === "" || v === "null" || v === "~") return null;
  if (v.startsWith('"')) return JSON.parse(v) as unknown;
  if (v.startsWith("'")) return v.slice(1, -1).replace(/''/g, "'");
  if (v.startsWith("[")) return v.slice(1, -1).split(",").map((s) => s.trim()).filter(Boolean).map(scalar);
  if (v === "true" || v === "false") return v === "true";
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  return v;
}

export function parseFrontmatter(text: string): Record<string, unknown> | undefined {
  const m = FRONTMATTER.exec(text);
  if (!m) return undefined;
  const out: Record<string, unknown> = {};
  let list: unknown[] | null = null;
  for (const line of m[1].split("\n")) {
    if (!line.trim() || line.trimStart().startsWith("#")) continue;
    const item = /^\s+-\s*(.*)$/.exec(line);
    if (item && list) { list.push(scalar(item[1])); continue; }
    const kv = /^([^:\s][^:]*):(.*)$/.exec(line);
    if (!kv) throw new Error(`fake YAML can't read: ${line}`);
    const key = kv[1].trim();
    if (kv[2].trim() === "") {
      list = [];
      out[key] = list;
      continue;
    }
    list = null;
    out[key] = scalar(kv[2]);
  }
  // A key with nothing under it is null, not an empty list.
  for (const [k, v] of Object.entries(out)) if (Array.isArray(v) && v.length === 0 && !new RegExp(`^${k}:\\s*\\[\\]`, "m").test(m[1])) out[k] = null;
  return out;
}

function quote(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  const s = String(v);
  return /^[\w ./-]+$/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) && s.trim() === s && s !== "" && !["true", "false", "null"].includes(s) ? s : JSON.stringify(s);
}

function stringify(fm: Record<string, unknown>): string {
  return Object.entries(fm).map(([k, v]) => {
    if (Array.isArray(v)) return v.length === 0 ? `${k}: []\n` : `${k}:\n${v.map((x) => `  - ${quote(x)}\n`).join("")}`;
    const q = quote(v);
    return q === "" ? `${k}:\n` : `${k}: ${q}\n`;
  }).join("");
}
