/**
 * Checks against the real Sleeper API. Run with `npm run test:live`; `npm test` never runs this file.
 * They catch API changes that the recorded fixtures in tests/fixtures can't.
 *
 * The account to test against comes from SLEEPER_TEST_USERNAME and SLEEPER_TEST_LEAGUE_ID. Without
 * them the checks are skipped with a message. Milestone 2 adds the checks themselves.
 */
import { describe, it } from "node:test";

const username = process.env.SLEEPER_TEST_USERNAME;
const leagueId = process.env.SLEEPER_TEST_LEAGUE_ID;
const skip = !username || !leagueId ? "set SLEEPER_TEST_USERNAME and SLEEPER_TEST_LEAGUE_ID to run the live checks" : false;

describe("live Sleeper API", { timeout: 120_000 }, () => {
  it("has a test account to check against", { skip }, () => {});
});
