/**
 * The generated region of a note: the text between `<!-- sleeper:generated -->` and
 * `<!-- sleeper:end -->`. The plugin owns only that text; everything outside it is the user's. Pure.
 */

export const GEN_START = "<!-- sleeper:generated -->";
export const GEN_END = "<!-- sleeper:end -->";

/** The region's text as it should be stored for this body. */
export function regionText(body: string): string {
  const b = body.replace(/^\n+|\s+$/g, "");
  return b ? `\n${b}\n` : "\n";
}

/** Where the region's text starts and ends (just after the start marker, at the end marker), or null without both markers. */
function findRegion(text: string): { from: number; to: number } | null {
  const start = text.indexOf(GEN_START);
  if (start < 0) return null;
  const from = start + GEN_START.length;
  const to = text.indexOf(GEN_END, from);
  return to < 0 ? null : { from, to };
}

/** The text between the markers, or null if either marker is missing. */
export function readRegion(text: string): string | null {
  const r = findRegion(text);
  return r ? text.slice(r.from, r.to) : null;
}

/**
 * The note with its region replaced by `body`, or null if either marker is missing (the plugin then
 * leaves the body alone). Only the first region is used. Returns the same string when nothing changes.
 */
export function replaceRegion(text: string, body: string): string | null {
  const r = findRegion(text);
  if (!r) return null;
  const inner = regionText(body);
  if (text.slice(r.from, r.to) === inner) return text;
  return text.slice(0, r.from) + inner + text.slice(r.to);
}

/**
 * A new note: its two identifying properties, an empty region and a **My notes** heading. The
 * writer then fills in the region and the rest of the owned properties. `sleeper_id` is a quoted
 * string, as every ID is.
 */
export function skeleton(type: string, id: string): string {
  return `---\nsleeper_type: ${type}\nsleeper_id: ${JSON.stringify(id)}\n---\n\n${GEN_START}\n${GEN_END}\n\n## My notes\n\n`;
}
