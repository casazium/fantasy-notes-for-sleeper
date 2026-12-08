import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { FakeVault } from "../fake-vault";
import { BASE_FILE, ensureBase, recreateBase } from "../../src/sync/base";

describe("Sleeper.base", () => {
  it("has the three views, filtered on sleeper_type and never on folder", () => {
    for (const view of ["Standings", "Players", "Injuries"]) assert.match(BASE_FILE, new RegExp(`name: ${view}\\n`));
    assert.match(BASE_FILE, /'sleeper_type == "team"'[\s\S]*property: sleeper_league[\s\S]*property: sleeper_rank\n {8}direction: ASC/);
    assert.match(BASE_FILE, /'!injury_status.isEmpty\(\)'[\s\S]*property: injury_status/);
    assert.match(BASE_FILE, /formulas:\n {2}team: link\(file\.path, team_name\)\n/, "Standings links each team to its note");
    assert.match(BASE_FILE, /name: Standings\n[\s\S]*?order:\n {6}- formula\.team\n/);
    assert.doesNotMatch(BASE_FILE, /file\.folder|inFolder/);
    assert.doesNotMatch(BASE_FILE, /\t/);
  });

  it("is created when missing, with its folders, and never changed after", async () => {
    const v = new FakeVault();
    const app = v.app();
    const first = await ensureBase(app, "Fantasy/Sleeper");
    assert.ok(first.created);
    assert.equal(v.text("Fantasy/Sleeper/Sleeper.base"), BASE_FILE);
    v.edit("Fantasy/Sleeper/Sleeper.base", () => "my edited base");
    const second = await ensureBase(app, "Fantasy/Sleeper");
    assert.ok(!second.created);
    assert.equal(v.text("Fantasy/Sleeper/Sleeper.base"), "my edited base");
    assert.ok((await ensureBase(app, "")).created);
    assert.ok(v.files.has("Sleeper.base"));
  });

  it("refuses a folder in the base's place", async () => {
    const v = new FakeVault();
    v.folders.add("S");
    v.folders.add("S/Sleeper.base");
    await assert.rejects(ensureBase(v.app(), "S"), /isn't a file/);
    await assert.rejects(recreateBase(v.app(), "S"), /isn't a file/);
  });

  it("Recreate keeps the old base as (old), then (old 2)", async () => {
    const v = new FakeVault();
    const app = v.app();
    const fresh = await recreateBase(app, "S");
    assert.equal(fresh.kept, undefined);
    v.edit("S/Sleeper.base", () => "edit 1");
    assert.equal((await recreateBase(app, "S")).kept, "S/Sleeper (old).base");
    v.edit("S/Sleeper.base", () => "edit 2");
    assert.equal((await recreateBase(app, "S")).kept, "S/Sleeper (old 2).base");
    assert.equal(v.text("S/Sleeper (old).base"), "edit 1");
    assert.equal(v.text("S/Sleeper (old 2).base"), "edit 2");
    assert.equal(v.text("S/Sleeper.base"), BASE_FILE);
  });
});
