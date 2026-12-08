import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { candidatePaths, fallbackName, leagueFolders, noteFolder, safeName, sanitizeName, weekName } from "../../src/vault/paths";

describe("sanitizeName", () => {
  it("removes characters file systems reject and ones that break links", () => {
    assert.equal(sanitizeName('A/B\\C:D*E?F"G<H>I|J'), "ABCDEFGHIJ");
    assert.equal(sanitizeName("#1 [Team] ^up"), "1 Team up");
    assert.equal(sanitizeName("Tab\there\u0000"), "Tab here");
  });

  it("keeps apostrophes, accents and inner dots", () => {
    assert.equal(sanitizeName("Ja'Marr Chase"), "Ja'Marr Chase");
    assert.equal(sanitizeName("Amon-Ra St. Brown"), "Amon-Ra St. Brown");
    assert.equal(sanitizeName("Équipe Ñ"), "Équipe Ñ");
  });

  it("trims leading and trailing dots and spaces, and squeezes spaces", () => {
    assert.equal(sanitizeName("  ..Team   Name..  "), "Team Name");
    assert.equal(sanitizeName("..."), "");
    assert.equal(sanitizeName("///"), "");
  });
});

describe("safeName and fallbackName", () => {
  it("falls back to type and ID, with : as -", () => {
    assert.equal(fallbackName("team", "123:4"), "team 123-4");
    assert.equal(safeName("???", "team", "123:4"), "team 123-4");
    assert.equal(safeName("Real", "team", "123:4"), "Real");
  });
});

describe("candidatePaths", () => {
  it("tries a player's name, then with the position, then with the player ID", () => {
    assert.deepEqual(candidatePaths("Sleeper/Players", "player", "4046", "Patrick Mahomes", "QB"), [
      "Sleeper/Players/Patrick Mahomes.md",
      "Sleeper/Players/Patrick Mahomes (QB).md",
      "Sleeper/Players/Patrick Mahomes (4046).md",
    ]);
  });

  it("skips the position step when there is none", () => {
    assert.deepEqual(candidatePaths("P", "player", "9", "X", ""), ["P/X.md", "P/X (9).md"]);
    assert.deepEqual(candidatePaths("P", "player", "9", "X"), ["P/X.md", "P/X (9).md"]);
  });

  it("uses the sleeper_id, with : as -, for every other note type", () => {
    assert.deepEqual(candidatePaths("L/Teams", "team", "11:3", "Team/Name: Two"), ["L/Teams/TeamName Two.md", "L/Teams/TeamName Two (11-3).md"]);
    assert.deepEqual(candidatePaths("L", "transactions", "11", "Transactions"), ["L/Transactions.md", "L/Transactions (11).md"]);
    assert.deepEqual(candidatePaths("L/Matchups", "matchup", "11:1", weekName(1)), ["L/Matchups/W01.md", "L/Matchups/W01 (11-1).md"]);
  });

  it("names a note that sanitises to nothing after its type and ID", () => {
    assert.deepEqual(candidatePaths("L/Teams", "team", "11:3", "|||"), ["L/Teams/team 11-3.md", "L/Teams/team 11-3 (11-3).md"]);
  });

  it("works at the vault root", () => {
    assert.deepEqual(candidatePaths("", "league", "1", "L"), ["L.md", "L (1).md"]);
  });
});

describe("noteFolder and weekName", () => {
  it("puts each note type in its folder", () => {
    assert.equal(noteFolder("player", "Sleeper", "Sleeper/2026/L"), "Sleeper/Players");
    assert.equal(noteFolder("team", "Sleeper", "Sleeper/2026/L"), "Sleeper/2026/L/Teams");
    assert.equal(noteFolder("matchup", "Sleeper", "Sleeper/2026/L"), "Sleeper/2026/L/Matchups");
    assert.equal(noteFolder("league", "Sleeper", "Sleeper/2026/L"), "Sleeper/2026/L");
    assert.equal(noteFolder("transactions", "Sleeper", "Sleeper/2026/L"), "Sleeper/2026/L");
    assert.equal(weekName(9), "W09");
    assert.equal(weekName(18), "W18");
  });
});

describe("leagueFolders", () => {
  it("gives each league <root>/<season>/<name>", () => {
    const r = leagueFolders("Sleeper", [{ id: "2", name: "Dynasty: Bros", season: "2026" }], new Map());
    assert.equal(r.get("2"), "Sleeper/2026/Dynasty Bros");
  });

  it("adds the league ID when two tracked leagues share a name and season, the lower ID keeping the plain name", () => {
    const r = leagueFolders("Sleeper", [{ id: "9", name: "Same", season: "2026" }, { id: "3", name: "same", season: "2026" }, { id: "5", name: "Same", season: "2027" }], new Map());
    assert.equal(r.get("3"), "Sleeper/2026/same");
    assert.equal(r.get("9"), "Sleeper/2026/Same (9)");
    assert.equal(r.get("5"), "Sleeper/2027/Same");
  });

  it("respects a folder that already holds another league's note, and keeps a league's own folder", () => {
    const owners = new Map([["Sleeper/2026/Same", "7"]]);
    assert.equal(leagueFolders("Sleeper", [{ id: "8", name: "Same", season: "2026" }], owners).get("8"), "Sleeper/2026/Same (8)");
    assert.equal(leagueFolders("Sleeper", [{ id: "7", name: "Same", season: "2026" }], owners).get("7"), "Sleeper/2026/Same");
  });

  it("names a league that sanitises to nothing after its ID", () => {
    assert.equal(leagueFolders("S", [{ id: "4", name: "///", season: "" }], new Map()).get("4"), "S/league 4");
  });
});
