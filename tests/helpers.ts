import { readFileSync } from "node:fs";
import { __setRequestHandler, type FakeResponse } from "obsidian";
import { SLEEPER_API } from "../src/sleeper/client";

(globalThis as unknown as { window: unknown }).window = globalThis;

/** A JSON file from tests/fixtures, e.g. `fixture("recorded/league.json")`. */
export function fixture<T = unknown>(name: string): T {
  return JSON.parse(readFileSync(new URL(`fixtures/${name}`, import.meta.url), "utf8")) as T;
}

/**
 * Serve Sleeper paths (such as "/league/1/rosters") from a table; anything else is a 404 with a null
 * body, as Sleeper answers an unknown league. Fails the test if a request goes to any other host.
 */
export function serve(routes: Record<string, FakeResponse | (() => FakeResponse | Promise<FakeResponse>)>) {
  __setRequestHandler((url) => {
    if (!url.startsWith(SLEEPER_API + "/")) throw new Error(`request outside the Sleeper API: ${url}`);
    const route = routes[url.slice(SLEEPER_API.length)];
    if (route === undefined) return { status: 404, json: null };
    return typeof route === "function" ? route() : route;
  });
}
