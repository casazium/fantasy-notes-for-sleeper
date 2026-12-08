/**
 * Links between generated notes. Property links are `[[<linktext>|<display>]]` with the shortest
 * unique linktext; body links follow the user's link settings. Both point at the file the index found,
 * so they keep working after the user moves or renames a note.
 */
import type { TFile } from "obsidian";

/** The two Obsidian calls links need (`MetadataCache.fileToLinktext`, `FileManager.generateMarkdownLink`). */
export interface LinkMaker {
  fileToLinktext(file: TFile, sourcePath: string, omitMdExtension?: boolean): string;
  generateMarkdownLink(file: TFile, sourcePath: string, subpath?: string, alias?: string): string;
}

/** A display name safe inside a link: `|`, `[`, `]`, `#` and `^` removed, spaces tidied. */
export function cleanDisplay(name: string): string {
  return name.replace(/[|[\]#^]/g, "").replace(/\s+/g, " ").trim();
}

/** A link for a property value: `[[<linktext>|<display>]]`. */
export function propertyLink(links: LinkMaker, file: TFile, sourcePath: string, display: string): string {
  const text = cleanDisplay(display) || file.basename;
  return `[[${links.fileToLinktext(file, sourcePath, true)}|${text}]]`;
}

/** A link for the generated text, in the user's link format. */
export function bodyLink(links: LinkMaker, file: TFile, sourcePath: string, display: string): string {
  return links.generateMarkdownLink(file, sourcePath, undefined, cleanDisplay(display) || file.basename);
}

/** The two Obsidian objects that make links, as one `LinkMaker`. */
export function linkMaker(app: { metadataCache: Pick<LinkMaker, "fileToLinktext">; fileManager: Pick<LinkMaker, "generateMarkdownLink"> }): LinkMaker {
  return {
    fileToLinktext: (f, s, o) => app.metadataCache.fileToLinktext(f, s, o),
    generateMarkdownLink: (f, s, sub, a) => app.fileManager.generateMarkdownLink(f, s, sub, a),
  };
}
