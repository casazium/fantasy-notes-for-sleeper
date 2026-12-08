import { Plugin } from "obsidian";
import { FantasyNotesSettingTab } from "./settings";

/**
 * Fantasy Notes for Sleeper. `onload` only registers things (commands, ribbon icon and the settings tab
 * as later milestones add them) and does no other work, so it costs nothing at startup.
 */
export default class FantasyNotesPlugin extends Plugin {
  onload(): void {
    this.addSettingTab(new FantasyNotesSettingTab(this.app, this));
  }
}
