import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { App, TFile } from "obsidian";
import "../helpers";
import { FakeVault } from "../fake-vault";
import { NoteIndex, waitForMetadata } from "../../src/vault/index";
import { bodyLink, cleanDisplay, linkMaker, propertyLink } from "../../src/vault/links";
import { resolveNote, sameValue, writeNote, type PropertyValue } from "../../src/vault/noteWriter";
import { leagueFolders, noteFolder } from "../../src/vault/paths";
import { GEN_END, GEN_START } from "../../src/vault/sections";

/**
 * A stand-in for the renderers of milestone 5: a league note whose standings link every team, and a
 * team note per team linking back, written through the real resolve and write steps the way a sync
 * will. Returns the counts a sync would report.
 */
async function sync(vault: FakeVault, league: { id: string; name: string; season: string }, teams: { roster: number; name: string; wins: number }[]) {
  const app = vault.app();
  const index = new NoteIndex(app);
  const links = linkMaker(app);
  const folder = leagueFolders("Sleeper", [league], index.leagueFolderOwners()).get(league.id) ?? "";
  const counts = { created: 0, updated: 0, unchanged: 0, missingMarkers: [] as string[], duplicates: index.duplicates() };
  // Resolve every file before rendering any, so every link has a target.
  const leagueNote = await resolveNote(app, index, { type: "league", id: league.id, folder, name: league.name });
  const teamNotes = [];
  for (const t of teams) teamNotes.push({ t, ...(await resolveNote(app, index, { type: "team", id: `${league.id}:${t.roster}`, folder: noteFolder("team", "Sleeper", folder), name: t.name })) });
  const write = async (n: { file: TFile; created: boolean }, props: Record<string, PropertyValue>, body: string) => {
    const r = await writeNote(app, n.file, props, body);
    if (n.created) counts.created++;
    else if (r.changed) counts.updated++;
    else counts.unchanged++;
    if (r.missingMarkers) counts.missingMarkers.push(n.file.path);
  };
  const lf = leagueNote.file;
  await write(leagueNote, {
    sleeper_type: "league", sleeper_id: league.id, league_name: league.name, sleeper_season: Number(league.season), sleeper_teams: teams.length,
    my_team: teamNotes.length ? propertyLink(links, teamNotes[0].file, lf.path, teamNotes[0].t.name) : null,
  }, ["| Rank | Team |", "| --- | --- |", ...teamNotes.map((n, i) => `| ${i + 1} | ${bodyLink(links, n.file, lf.path, n.t.name)} |`)].join("\n"));
  for (const n of teamNotes) {
    await write(n, {
      sleeper_type: "team", sleeper_id: `${league.id}:${n.t.roster}`, sleeper_league: propertyLink(links, lf, n.file.path, league.name),
      sleeper_season: Number(league.season), team_name: n.t.name, wins: n.t.wins,
    }, `**${n.t.name}** in ${bodyLink(links, lf, n.file.path, league.name)}. Wins: ${n.t.wins}.`);
  }
  return counts;
}

const LEAGUE = { id: "111", name: "Dynasty Bros", season: "2026" };
const TEAMS = [{ roster: 1, name: "Team Alpha", wins: 3 }, { roster: 2, name: "Team Beta", wins: 2 }];

describe("note writer in a fake vault", () => {
  it("creates notes with the skeleton, owned properties and links", async () => {
    const v = new FakeVault();
    const c = await sync(v, LEAGUE, TEAMS);
    assert.deepEqual([c.created, c.updated, c.unchanged], [3, 0, 0]);
    const league = v.text("Sleeper/2026/Dynasty Bros/Dynasty Bros.md");
    assert.match(league, /^---\nsleeper_type: league\nsleeper_id: "111"\nleague_name: Dynasty Bros\nsleeper_season: 2026\nsleeper_teams: 2\nmy_team: "\[\[Team Alpha\|Team Alpha\]\]"\n---\n\n<!-- sleeper:generated -->\n/);
    assert.match(league, /\| 2 \| \[\[Team Beta\|Team Beta\]\] \|/);
    assert.ok(league.endsWith(`${GEN_END}\n\n## My notes\n\n`));
    assert.deepEqual(v.frontmatter("Sleeper/2026/Dynasty Bros/Teams/Team Beta.md"), {
      sleeper_type: "team", sleeper_id: "111:2", sleeper_league: "[[Dynasty Bros|Dynasty Bros]]", sleeper_season: 2026, team_name: "Team Beta", wins: 2,
    });
  });

  it("writes nothing on a second render with the same data", async () => {
    const v = new FakeVault();
    await sync(v, LEAGUE, TEAMS);
    v.writes = [];
    const c = await sync(v, LEAGUE, TEAMS);
    assert.deepEqual(v.writes, []);
    assert.deepEqual([c.created, c.updated, c.unchanged], [0, 0, 3]);
  });

  it("writes only the note whose data changed, body and property", async () => {
    const v = new FakeVault();
    await sync(v, LEAGUE, TEAMS);
    v.writes = [];
    const c = await sync(v, LEAGUE, [TEAMS[0], { ...TEAMS[1], wins: 3 }]);
    assert.deepEqual(v.writes, ["process Sleeper/2026/Dynasty Bros/Teams/Team Beta.md", "frontmatter Sleeper/2026/Dynasty Bros/Teams/Team Beta.md"]);
    assert.deepEqual([c.created, c.updated, c.unchanged], [0, 1, 2]);
  });

  it("keeps the user's properties, tags and text outside the markers", async () => {
    const v = new FakeVault();
    await sync(v, LEAGUE, TEAMS);
    const path = "Sleeper/2026/Dynasty Bros/Teams/Team Alpha.md";
    v.edit(path, (t) => t
      .replace("---\n\n", "league: my own league\nseason: 1999\ntags:\n  - rival\n  - watch\nrating: 5\n---\n\nMy intro above the region.\n\n")
      .replace("## My notes\n\n", "## My notes\n\nTrade him by week 8.\n"));
    // A user's own edit inside the region is the plugin's to replace.
    v.edit(path, (t) => t.replace("Wins: 3.", "Wins: 3. (my edit)"));
    v.writes = [];
    await sync(v, LEAGUE, [{ ...TEAMS[0], wins: 4, name: "Team Alpha Renamed" }, TEAMS[1]]);
    const text = v.text(path);
    const fm = v.frontmatter(path);
    assert.equal(fm?.league, "my own league");
    assert.equal(fm?.season, 1999);
    assert.deepEqual(fm?.tags, ["rival", "watch"]);
    assert.equal(fm?.rating, 5);
    assert.equal(fm?.wins, 4);
    assert.equal(fm?.team_name, "Team Alpha Renamed");
    assert.match(text, /\n\nMy intro above the region\.\n\n<!-- sleeper:generated -->\n\*\*Team Alpha Renamed\*\* in \[\[Dynasty Bros\|Dynasty Bros\]\]\. Wins: 4\.\n<!-- sleeper:end -->\n\n## My notes\n\nTrade him by week 8\.\n$/);
    assert.doesNotMatch(text, /my edit/);
  });

  it("never renames a note: a renamed team keeps its file", async () => {
    const v = new FakeVault();
    await sync(v, LEAGUE, TEAMS);
    await sync(v, LEAGUE, [{ ...TEAMS[0], name: "New Name" }, TEAMS[1]]);
    assert.ok(v.files.has("Sleeper/2026/Dynasty Bros/Teams/Team Alpha.md"));
    assert.ok(!v.files.has("Sleeper/2026/Dynasty Bros/Teams/New Name.md"));
  });

  it("finds a moved or renamed note by its ID, links to it where it is, and makes no duplicate", async () => {
    const v = new FakeVault();
    await sync(v, LEAGUE, TEAMS);
    v.folders.add("Archive");
    v.move("Sleeper/2026/Dynasty Bros/Teams/Team Beta.md", "Archive/Beta (rival).md");
    v.writes = [];
    const c = await sync(v, LEAGUE, TEAMS);
    assert.equal(c.created, 0);
    assert.ok(!v.files.has("Sleeper/2026/Dynasty Bros/Teams/Team Beta.md"));
    // Only the league note's links changed.
    assert.deepEqual(v.writes, ["process Sleeper/2026/Dynasty Bros/Dynasty Bros.md"]);
    assert.match(v.text("Sleeper/2026/Dynasty Bros/Dynasty Bros.md"), /\[\[Beta \(rival\)\|Team Beta\]\]/);
  });

  it("follows the user's link format in the body, and uses wikilinks in properties", async () => {
    const v = new FakeVault();
    v.markdownLinks = true;
    await sync(v, LEAGUE, TEAMS);
    const t = v.text("Sleeper/2026/Dynasty Bros/Dynasty Bros.md");
    assert.match(t, /\[Team Alpha\]\(Sleeper\/2026\/Dynasty%20Bros\/Teams\/Team%20Alpha\.md\)/);
    assert.match(t, /my_team: "\[\[Team Alpha\|Team Alpha\]\]"/);
  });

  it("uses the shortest unique linktext when two notes share a name", async () => {
    const v = new FakeVault();
    v.add("Elsewhere/Team Alpha.md", "a note of the user's");
    await sync(v, LEAGUE, TEAMS);
    assert.match(v.text("Sleeper/2026/Dynasty Bros/Dynasty Bros.md"), /my_team: "\[\[Sleeper\/2026\/Dynasty Bros\/Teams\/Team Alpha\|Team Alpha\]\]"/);
  });

  it("gives namesakes separate notes and unambiguous links", async () => {
    const v = new FakeVault();
    await sync(v, LEAGUE, [{ roster: 1, name: "Same", wins: 1 }, { roster: 2, name: "Same", wins: 2 }]);
    assert.equal(v.frontmatter("Sleeper/2026/Dynasty Bros/Teams/Same.md")?.sleeper_id, "111:1");
    assert.equal(v.frontmatter("Sleeper/2026/Dynasty Bros/Teams/Same (111-2).md")?.sleeper_id, "111:2");
    const league = v.text("Sleeper/2026/Dynasty Bros/Dynasty Bros.md");
    assert.match(league, /\| 1 \| \[\[Same\|Same\]\] \|\n\| 2 \| \[\[Same \(111-2\)\|Same\]\] \|/);
  });

  it("does not take over a user's file at the default path", async () => {
    const v = new FakeVault();
    v.add("Sleeper/2026/Dynasty Bros/Teams/Team Alpha.md", "my own note\n");
    await sync(v, LEAGUE, TEAMS);
    assert.equal(v.text("Sleeper/2026/Dynasty Bros/Teams/Team Alpha.md"), "my own note\n");
    assert.equal(v.frontmatter("Sleeper/2026/Dynasty Bros/Teams/Team Alpha (111-1).md")?.sleeper_id, "111:1");
  });

  it("treats paths that differ only in case as taken", async () => {
    const v = new FakeVault();
    v.add("Sleeper/2026/Dynasty Bros/Teams/team alpha.md", "mine\n");
    await sync(v, LEAGUE, TEAMS);
    assert.ok(v.files.has("Sleeper/2026/Dynasty Bros/Teams/Team Alpha (111-1).md"));
  });

  it("numbers a note when every name is taken", async () => {
    const v = new FakeVault();
    v.add("Sleeper/2026/Dynasty Bros/Teams/Team Alpha.md", "mine\n");
    v.add("Sleeper/2026/Dynasty Bros/Teams/Team Alpha (111-1).md", "mine too\n");
    v.add("Sleeper/2026/Dynasty Bros/Teams/Team Alpha (111-1) 2.md", "and this\n");
    await sync(v, LEAGUE, TEAMS);
    assert.equal(v.frontmatter("Sleeper/2026/Dynasty Bros/Teams/Team Alpha (111-1) 3.md")?.sleeper_id, "111:1");
  });

  it("puts a second league of the same name and season in its own folder", async () => {
    const v = new FakeVault();
    await sync(v, LEAGUE, TEAMS);
    await sync(v, { ...LEAGUE, id: "222" }, TEAMS);
    assert.equal(v.frontmatter("Sleeper/2026/Dynasty Bros (222)/Dynasty Bros.md")?.sleeper_id, "222");
    assert.equal(v.frontmatter("Sleeper/2026/Dynasty Bros (222)/Teams/Team Alpha.md")?.sleeper_id, "222:1");
    // Each league note links its own teams.
    assert.match(v.text("Sleeper/2026/Dynasty Bros (222)/Dynasty Bros.md"), /\[\[Sleeper\/2026\/Dynasty Bros \(222\)\/Teams\/Team Alpha\|Team Alpha\]\]/);
  });

  it("reports duplicates and writes only the oldest", async () => {
    const v = new FakeVault();
    await sync(v, LEAGUE, TEAMS);
    const original = "Sleeper/2026/Dynasty Bros/Teams/Team Alpha.md";
    v.add("Copies/Team Alpha copy.md", v.text(original), 999_999);
    v.add("Copies/Team Alpha older.md", v.text(original).replace("wins: 3", "wins: 0"), 1);
    v.writes = [];
    const c = await sync(v, LEAGUE, [{ ...TEAMS[0], wins: 5 }, TEAMS[1]]);
    assert.deepEqual(c.duplicates, [{ type: "team", id: "111:1", kept: "Copies/Team Alpha older.md", others: [original, "Copies/Team Alpha copy.md"] }]);
    assert.ok(v.writes.every((w) => !w.endsWith(original) && !w.endsWith("Team Alpha copy.md")));
    assert.equal(v.frontmatter("Copies/Team Alpha older.md")?.wins, 5);
    assert.equal(v.frontmatter("Copies/Team Alpha copy.md")?.wins, 3);
  });

  it("with the markers deleted, leaves the body alone but still updates owned properties", async () => {
    const v = new FakeVault();
    await sync(v, LEAGUE, TEAMS);
    const path = "Sleeper/2026/Dynasty Bros/Teams/Team Beta.md";
    v.edit(path, (t) => t.replace(GEN_START, "").replace(GEN_END, ""));
    const before = v.text(path).replace(/^---[\s\S]*?---\n/, "");
    const c = await sync(v, LEAGUE, [TEAMS[0], { ...TEAMS[1], wins: 9 }]);
    assert.deepEqual(c.missingMarkers, [path]);
    assert.equal(v.frontmatter(path)?.wins, 9);
    assert.equal(v.text(path).replace(/^---[\s\S]*?---\n/, ""), before);
  });

  it("creates the folders it needs", async () => {
    const v = new FakeVault();
    await sync(v, LEAGUE, TEAMS);
    for (const f of ["Sleeper", "Sleeper/2026", "Sleeper/2026/Dynasty Bros", "Sleeper/2026/Dynasty Bros/Teams"]) assert.ok(v.folders.has(f), f);
  });

  it("cleans display names in links", async () => {
    const v = new FakeVault();
    await sync(v, { ...LEAGUE, name: "Bros | #1 [2026]" }, [{ roster: 1, name: "A|B]#^", wins: 0 }]);
    const league = v.text("Sleeper/2026/Bros 1 2026/Bros 1 2026.md");
    assert.match(league, /my_team: "\[\[AB\|AB\]\]"/);
    assert.match(league, /league_name: "Bros \| #1 \[2026\]"/, "the property keeps the real name");
  });
});

describe("NoteIndex", () => {
  it("ignores files without both properties, unknown types and blank IDs, and accepts unquoted numeric IDs", () => {
    const v = new FakeVault();
    v.add("a.md", "---\nsleeper_type: player\n---\n");
    v.add("b.md", "---\nsleeper_id: \"1\"\n---\n");
    v.add("c.md", "---\nsleeper_type: draft\nsleeper_id: \"1\"\n---\n");
    v.add("d.md", "---\nsleeper_type: player\nsleeper_id: \"  \"\n---\n");
    v.add("e.md", "---\nsleeper_type: player\nsleeper_id: 4046\n---\n");
    v.add("f.md", "no frontmatter");
    v.add("g.canvas", "{}");
    const index = new NoteIndex(v.app());
    assert.equal(index.get("player", "4046")?.path, "e.md");
    assert.equal(index.get("player", "1"), undefined);
    assert.equal(index.isTaken("G.CANVAS"), true);
    assert.equal(index.isTaken("nothing.md"), false);
    assert.deepEqual(index.duplicates(), []);
  });

  it("breaks a tie in creation time by path, and lists duplicates by kept path", () => {
    const v = new FakeVault();
    const note = (id: string) => `---\nsleeper_type: player\nsleeper_id: "${id}"\n---\n`;
    v.add("z.md", note("1"), 5);
    v.add("y.md", note("1"), 5);
    v.add("b.md", note("2"), 5);
    v.add("a.md", note("2"), 6);
    const index = new NoteIndex(v.app());
    assert.equal(index.get("player", "1")?.path, "y.md");
    assert.deepEqual(index.duplicates().map((d) => [d.kept, d.others]), [["b.md", ["a.md"]], ["y.md", ["z.md"]]]);
  });

  it("maps league folders to their league, including a league note at the vault root", () => {
    const v = new FakeVault();
    v.add("Top.md", "---\nsleeper_type: league\nsleeper_id: \"5\"\n---\n");
    v.add("S/2026/L/L.md", "---\nsleeper_type: league\nsleeper_id: \"6\"\n---\n");
    v.add("S/2026/L/Teams/T.md", "---\nsleeper_type: team\nsleeper_id: \"6:1\"\n---\n");
    assert.deepEqual([...new NoteIndex(v.app()).leagueFolderOwners()], [["", "5"], ["S/2026/L", "6"]]);
  });
});

describe("waitForMetadata", () => {
  const cache = (initialized?: boolean) => {
    const listeners: (() => unknown)[] = [];
    let removed = 0;
    return {
      initialized,
      on: (_: "resolved", cb: () => unknown) => { listeners.push(cb); return cb; },
      offref: () => { removed++; },
      fire: () => { for (const l of listeners) l(); },
      get removed() { return removed; },
      get listeners() { return listeners.length; },
    };
  };

  it("returns at once when the cache is ready", async () => {
    const c = cache(true);
    await waitForMetadata(c, 10, () => assert.fail("no timer"));
    assert.equal(c.listeners, 0);
  });

  it("waits for the next resolved event, then stops listening", async () => {
    const c = cache();
    let timer: (() => void) | null = null;
    const p = waitForMetadata(c, 10_000, (fn) => { timer = fn; });
    c.fire();
    await p;
    assert.equal(c.removed, 1);
    (timer as unknown as () => void)();
    assert.equal(c.removed, 1, "the timer after the event does nothing more");
  });

  it("gives up after the timeout", async () => {
    const c = cache(false);
    await waitForMetadata(c, 5);
    assert.equal(c.removed, 1);
  });
});

describe("sameValue", () => {
  it("compares stored properties with computed values", () => {
    assert.ok(sameValue("a", "a"));
    assert.ok(!sameValue("1", 1));
    assert.ok(sameValue(null, null) && sameValue(undefined, null) && sameValue("", null) && sameValue(null, ""));
    assert.ok(!sameValue("x", null));
    assert.ok(sameValue(["a", "b"], ["a", "b"]) && sameValue([], []));
    assert.ok(!sameValue(["a"], ["a", "b"]) && !sameValue(["b", "a"], ["a", "b"]) && !sameValue("a", ["a"]) && !sameValue(null, []));
  });
});

describe("links", () => {
  it("cleans display names and falls back to the file name", () => {
    assert.equal(cleanDisplay(" A | B [x] #1 ^ "), "A B x 1");
    const v = new FakeVault();
    const file = v.add("N/Note.md", "");
    const links = linkMaker(v.app() as App);
    assert.equal(propertyLink(links, file, "x.md", "|#"), "[[Note|Note]]");
    assert.equal(bodyLink(links, file, "x.md", "[]"), "[[Note|Note]]");
  });
});

describe("writeNote edge cases", () => {
  it("writes list properties as copies, and compares them on the next write", async () => {
    const v = new FakeVault();
    const app = v.app();
    const index = new NoteIndex(app);
    const { file } = await resolveNote(app, index, { type: "player", id: "4046", folder: "Sleeper/Players", name: "Patrick Mahomes", position: "QB" });
    const teams = ["[[Team Alpha|Team Alpha]]", "[[Other|Other]]"];
    const props = { sleeper_type: "player", sleeper_id: "4046", injury_status: null, rostered_by: teams, sleeper_leagues: [] as string[] };
    assert.deepEqual(await writeNote(app, file, props, "Body"), { changed: true, missingMarkers: false });
    teams.push("changed after writing");
    const fm = v.frontmatter("Sleeper/Players/Patrick Mahomes.md");
    assert.deepEqual(fm?.rostered_by, ["[[Team Alpha|Team Alpha]]", "[[Other|Other]]"]);
    assert.deepEqual(fm?.sleeper_leagues, []);
    assert.equal(fm?.injury_status, null);
    v.writes = [];
    assert.deepEqual(await writeNote(app, file, { ...props, rostered_by: teams.slice(0, 2) }, "Body"), { changed: false, missingMarkers: false });
    assert.deepEqual(v.writes, []);
  });

  it("writes every property when the metadata cache has nothing for the file yet", async () => {
    const v = new FakeVault();
    const real = v.app();
    const file = v.add("N.md", "---\nsleeper_type: team\n---\n");
    const app = { ...real, metadataCache: { ...real.metadataCache, getFileCache: () => null } } as unknown as App;
    assert.deepEqual(await writeNote(app, file, { sleeper_type: "team" }, "x"), { changed: true, missingMarkers: true });
    // processFrontMatter was called (changed: true), but writing the same value changed no text.
    assert.deepEqual(v.writes, []);
  });

  it("leaves the text alone if the markers vanish between reading and writing", async () => {
    const v = new FakeVault();
    const real = v.app();
    const file = v.add("N.md", `${GEN_START}\nold\n${GEN_END}\n`);
    const app = { ...real, vault: { ...real.vault, read: async () => `${GEN_START}\nold\n${GEN_END}\n`, process: real.vault.process } } as unknown as App;
    v.edit("N.md", () => "user removed the markers just now\n");
    await writeNote(app, file, {}, "new");
    assert.equal(v.text("N.md"), "user removed the markers just now\n");
  });

  it("creates a note at the vault root without making a folder", async () => {
    const v = new FakeVault();
    const app = v.app();
    const { file, created } = await resolveNote(app, new NoteIndex(app), { type: "league", id: "1", folder: "", name: "Root League" });
    assert.equal(file.path, "Root League.md");
    assert.ok(created);
    assert.equal(v.folders.size, 0);
  });
});
