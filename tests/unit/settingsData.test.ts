import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { cleanFolder, DEFAULT_FOLDER, defaultSettings, formatSyncTime, readSettings } from "../../src/settingsData";

describe("readSettings", () => {
  it("gives the defaults for an empty or missing data.json", () => {
    assert.deepEqual(readSettings(null), defaultSettings());
    assert.deepEqual(readSettings(undefined), defaultSettings());
    assert.deepEqual(readSettings("nonsense"), defaultSettings());
    assert.deepEqual(defaultSettings(), { username: "", userId: "", folder: "Sleeper", leagues: [], lastSync: null });
  });

  it("keeps saved values", () => {
    const saved = { username: "test_manager", userId: "101", folder: "Fantasy/Sleeper", leagues: [{ id: "1", name: "A", season: "2026" }], lastSync: 1765000000000 };
    assert.deepEqual(readSettings(saved), saved);
  });

  it("replaces wrong-typed values with defaults", () => {
    const s = readSettings({ username: 5, userId: null, folder: "", leagues: "x", lastSync: "yesterday" });
    assert.deepEqual(s, defaultSettings());
    assert.equal(readSettings({ lastSync: Number.NaN }).lastSync, null);
  });

  it("drops leagues without a numeric ID and repeated leagues, and names unnamed ones", () => {
    const s = readSettings({ leagues: [null, 7, { id: "" }, { id: "abc" }, { id: "1", name: "First", season: 2026 }, { id: "1", name: "Again" }, { id: "2" }] });
    assert.deepEqual(s.leagues, [{ id: "1", name: "First", season: "" }, { id: "2", name: "League 2", season: "" }]);
  });
});

describe("cleanFolder", () => {
  it("tidies slashes and falls back to the default", () => {
    assert.equal(cleanFolder("  Fantasy//Sleeper/ "), "Fantasy/Sleeper");
    assert.equal(cleanFolder("\\Fantasy\\Sleeper"), "Fantasy/Sleeper");
    assert.equal(cleanFolder("/"), DEFAULT_FOLDER);
    assert.equal(cleanFolder("   "), DEFAULT_FOLDER);
  });
});

describe("formatSyncTime", () => {
  it("says Never before the first sync, else the date and time", () => {
    assert.equal(formatSyncTime(null), "Never");
    const t = formatSyncTime(Date.UTC(2026, 11, 8, 18, 30), "en-US");
    assert.match(t, /^Dec \d+, 2026, \d+:\d\d\s?[AP]M$/); // the minute depends on the time zone (India is +5:30)
  });
});
