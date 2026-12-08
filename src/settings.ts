import { PluginSettingTab, requireApiVersion, Setting, type App, type SettingDefinitionItem } from "obsidian";
import type FantasyNotesPlugin from "./main";
import { checkUsername } from "./sleeper/account";
import { cleanFolder, DEFAULT_FOLDER, formatSyncTime } from "./settingsData";

const INTRO = "Reads your leagues from Sleeper's public API (api.sleeper.app). No account, password or key is needed, and nothing is sent anywhere else.";
const USERNAME_NAME = "Sleeper username";
const FOLDER_NAME = "Notes folder";
const FOLDER_DESC = "Where new notes go. Notes already made are found wherever they are and are not moved.";
/** The empty leagues list's hint: check the username first, or, once it's checked, choose leagues. */
function leaguesEmpty(userId: string): string {
  return userId ? "No leagues yet. Choose the leagues to sync." : "No leagues yet. Check your username, then choose leagues.";
}

/**
 * The settings tab: the username with its Check button, the tracked leagues, the notes folder and the
 * last sync time. Like Forecast Journal, it gives Obsidian 1.13+ declarative settings (so they appear
 * in settings search) and draws the same settings in display() for 1.10.3 to 1.12. The rows that are
 * more than one control (username, leagues) are drawn by the same functions in both.
 */
export class FantasyNotesSettingTab extends PluginSettingTab {
  private readonly plugin: FantasyNotesPlugin;
  /** The username field's text. Typing only changes this; Check is the only thing that asks Sleeper. */
  private typed: string | null = null;
  private message = "";

  constructor(app: App, plugin: FantasyNotesPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  /**
   * Redraws after the settings changed (a check, a league added or removed, a sync). The one version
   * check in the plugin: 1.13+ redraws declarative settings with update(), which older versions lack.
   */
  refresh(): void {
    if (requireApiVersion("1.13.0")) this.update();
    else this.display();
  }

  /** Obsidian 1.13+: declarative settings (searchable). Older versions use display() below. */
  getSettingDefinitions(): SettingDefinitionItem[] {
    const s = this.plugin.settings;
    return [
      { name: "About", desc: INTRO },
      { name: USERNAME_NAME, aliases: ["user", "account"], render: (setting) => this.drawUsername(setting) },
      {
        type: "list",
        heading: "Leagues",
        emptyState: leaguesEmpty(s.userId),
        items: s.leagues.map((l) => ({ id: l.id, name: l.name, desc: leagueDesc(l.season, l.id) })),
        onDelete: (i) => void this.removeLeague(i),
        addItem: { name: "Choose leagues", action: () => this.plugin.openPicker() },
      },
      { name: FOLDER_NAME, desc: FOLDER_DESC, control: { type: "folder", key: "folder", defaultValue: DEFAULT_FOLDER } },
      { name: "Last sync", desc: formatSyncTime(s.lastSync) },
    ];
  }

  getControlValue(key: string): unknown {
    return key === "folder" ? this.plugin.settings.folder : undefined;
  }

  async setControlValue(key: string, value: unknown): Promise<void> {
    if (key !== "folder") return;
    this.plugin.settings.folder = cleanFolder(typeof value === "string" ? value : "");
    await this.plugin.saveSettings();
  }

  /** Fallback for Obsidian versions before 1.13. */
  display(): void {
    const { containerEl } = this;
    const s = this.plugin.settings;
    containerEl.empty();
    containerEl.createEl("p", { cls: "setting-item-description", text: INTRO });
    this.drawUsername(new Setting(containerEl).setName(USERNAME_NAME));

    new Setting(containerEl).setName("Leagues").setHeading();
    if (s.leagues.length === 0) containerEl.createEl("p", { cls: "setting-item-description", text: leaguesEmpty(s.userId) });
    s.leagues.forEach((l, i) => {
      new Setting(containerEl).setName(l.name).setDesc(leagueDesc(l.season, l.id))
        .addExtraButton((b) => b.setIcon("trash").setTooltip("Stop tracking").onClick(() => void this.removeLeague(i)));
    });
    new Setting(containerEl).addButton((b) => b.setButtonText("Choose leagues").onClick(() => this.plugin.openPicker()));

    new Setting(containerEl).setName(FOLDER_NAME).setDesc(FOLDER_DESC)
      .addText((t) => t.setPlaceholder(DEFAULT_FOLDER).setValue(s.folder).onChange(async (v) => {
        s.folder = cleanFolder(v);
        await this.plugin.saveSettings();
      }));
    new Setting(containerEl).setName("Last sync").setDesc(formatSyncTime(s.lastSync));
  }

  hide(): void {
    this.typed = null;
    this.message = "";
  }

  private drawUsername(setting: Setting): void {
    const s = this.plugin.settings;
    const status = this.message || (s.userId ? `Checked: ${s.username}.` : "Type your username and press Check.");
    setting.setDesc(status);
    setting.addText((t) => t.setPlaceholder("Username").setValue(this.typed ?? s.username).onChange((v) => { this.typed = v; }));
    setting.addButton((b) => b.setButtonText("Check").setCta().onClick(async () => {
      b.setDisabled(true).setButtonText("Checking…");
      const r = await checkUsername(this.plugin.sleeper(), this.typed ?? s.username);
      b.setDisabled(false).setButtonText("Check");
      if ("error" in r) {
        this.message = r.error;
        setting.setDesc(r.error);
        return;
      }
      const changed = r.user.userId !== s.userId;
      // A different user: the old user's leagues no longer apply (their notes stay).
      if (changed) s.leagues = [];
      s.username = r.user.username;
      s.userId = r.user.userId;
      this.typed = null;
      const { username, displayName } = r.user;
      const shown = displayName && displayName.toLowerCase() !== username.toLowerCase() ? ` (${displayName})` : "";
      this.message = `Checked: ${username}${shown}.`;
      await this.plugin.saveSettings();
      this.refresh();
      if (changed || s.leagues.length === 0) this.plugin.openPicker();
    }));
  }

  private async removeLeague(index: number): Promise<void> {
    this.plugin.settings.leagues.splice(index, 1);
    await this.plugin.saveSettings();
    this.refresh();
  }
}

function leagueDesc(season: string, id: string): string {
  return season ? `${season} season · ID ${id}` : `ID ${id}`;
}
