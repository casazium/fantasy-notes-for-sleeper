import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { GEN_END, GEN_START, readRegion, regionText, replaceRegion, skeleton } from "../../src/vault/sections";

const note = (inner: string, before = "Intro\n", after = "\n\n## My notes\n\nMine.\n") => `${before}${GEN_START}${inner}${GEN_END}${after}`;

describe("regionText", () => {
  it("puts the body on its own lines, trimmed", () => {
    assert.equal(regionText("Body"), "\nBody\n");
    assert.equal(regionText("\n\nBody\n\n  "), "\nBody\n");
    assert.equal(regionText("  indented first line"), "\n  indented first line\n");
    assert.equal(regionText(""), "\n");
  });
});

describe("replaceRegion", () => {
  it("replaces only the text between the markers", () => {
    assert.equal(replaceRegion(note("\nold\n"), "new"), note("\nnew\n"));
  });

  it("returns the same text when the region already matches", () => {
    const t = note("\nsame\n");
    assert.equal(replaceRegion(t, "same"), t);
  });

  it("returns null when a marker is missing", () => {
    assert.equal(replaceRegion("no markers", "x"), null);
    assert.equal(replaceRegion(`${GEN_START} only start`, "x"), null);
    assert.equal(replaceRegion(`${GEN_END} before ${GEN_START}`, "x"), null);
  });

  it("uses the first region only", () => {
    const t = note("\na\n") + note("\nb\n", "", "");
    assert.equal(replaceRegion(t, "c"), note("\nc\n") + note("\nb\n", "", ""));
  });

  it("keeps Windows line endings outside the region", () => {
    const t = `A\r\n${GEN_START}\nold\n${GEN_END}\r\nB\r\n`;
    assert.equal(replaceRegion(t, "new"), `A\r\n${GEN_START}\nnew\n${GEN_END}\r\nB\r\n`);
  });
});

describe("readRegion", () => {
  it("reads the region, or null without markers", () => {
    assert.equal(readRegion(note("\nx\n")), "\nx\n");
    assert.equal(readRegion("plain"), null);
  });
});

describe("skeleton", () => {
  it("is the identifying properties, the empty region and My notes", () => {
    assert.equal(skeleton("team", "11:3"), `---\nsleeper_type: team\nsleeper_id: "11:3"\n---\n\n${GEN_START}\n${GEN_END}\n\n## My notes\n\n`);
    assert.equal(replaceRegion(skeleton("league", "1"), "Body"), `---\nsleeper_type: league\nsleeper_id: "1"\n---\n\n${GEN_START}\nBody\n${GEN_END}\n\n## My notes\n\n`);
  });
});
