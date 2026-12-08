import { PluginSettingTab, type SettingDefinitionItem } from "obsidian";

/**
 * The settings tab. Empty for now: the username with its Check button, the notes folder and the last
 * sync time come in milestone 3. Like Forecast Journal, it gives Obsidian 1.13+ declarative settings
 * (so they appear in settings search) and draws the same settings in display() for 1.10.3 to 1.12.
 */
export class FantasyNotesSettingTab extends PluginSettingTab {
  getSettingDefinitions(): SettingDefinitionItem[] {
    return [];
  }

  display(): void {
    this.containerEl.empty();
  }
}
