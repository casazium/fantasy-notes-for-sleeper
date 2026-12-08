/** The release files agree with each other and with the proposal's "Project setup". */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const json = (f: string) => JSON.parse(readFileSync(f, "utf8")) as Record<string, unknown>;

describe("manifest", () => {
  const manifest = json("manifest.json");
  const pkg = json("package.json");

  it("has the plugin's id, name, author and minimum app version", () => {
    assert.equal(manifest.id, "fantasy-notes-for-sleeper");
    assert.equal(manifest.name, "Fantasy Notes for Sleeper");
    assert.equal(manifest.author, "Casazium");
    assert.equal(manifest.authorUrl, "https://github.com/casazium");
    assert.equal(manifest.minAppVersion, "1.10.3");
    assert.equal(manifest.isDesktopOnly, false);
  });

  it("has the same version as package.json", () => {
    assert.equal(manifest.version, pkg.version);
  });

  it("has no runtime dependencies", () => {
    assert.equal(pkg.dependencies, undefined);
  });

  it("records the minimum app version for every released version", () => {
    for (const min of Object.values(json("versions.json"))) assert.equal(min, manifest.minAppVersion);
  });
});
