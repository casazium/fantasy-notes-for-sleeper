import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { matchupWeeksToFetch, transactionRounds } from "../../src/sync/weeks";

const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

describe("matchupWeeksToFetch", () => {
  it("fetches every week on the first sync", () => {
    assert.deepEqual(matchupWeeksToFetch(range(13), () => false), range(13));
  });

  it("later, fetches only the current and previous weeks, and any week whose note was deleted", () => {
    const has = (w: number) => w !== 4;
    assert.deepEqual(matchupWeeksToFetch(range(13), has), [4, 12, 13]);
    assert.deepEqual(matchupWeeksToFetch(range(1), () => true), [1]);
    assert.deepEqual(matchupWeeksToFetch([], () => true), []);
  });
});

describe("transactionRounds", () => {
  it("is every week in range, or round 1 before the season", () => {
    assert.deepEqual(transactionRounds(range(3)), [1, 2, 3]);
    assert.deepEqual(transactionRounds([]), [1]);
  });
});
