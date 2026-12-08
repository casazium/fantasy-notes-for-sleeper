import { Notice, Plugin } from "obsidian";
import { LeaguePickerModal } from "./leaguePicker";
import { FantasyNotesSettingTab } from "./settings";
import { defaultSettings, formatSyncTime, readSettings, type Settings } from "./settingsData";
import { errorText } from "./sleeper/account";
import { SleeperClient } from "./sleeper/client";
import { PlayerCache } from "./sleeper/playerCache";
import { applyRenewals } from "./sync/rollover";
import { recreateBase } from "./sync/base";
import { runSync, SyncLock, syncNotice } from "./sync/syncEngine";

/** Obsidian's settings window. Not in the public API; if it's missing, the notice alone still says what to do. */
interface SettingWindow { open(): void; openTabById(id: string): unknown }

/**
 * Fantasy Notes for Sleeper. `onload` reads the small data.json and registers the settings tab, the
 * "Sync now" command, its ribbon icon and the status bar item. It makes no request and reads no notes,
 * so it costs nothing at startup.
 */
export default class FantasyNotesPlugin extends Plugin {
  settings: Settings = defaultSettings();
  private client: SleeperClient | null = null;
  private players: PlayerCache | null = null;
  private readonly lock = new SyncLock();
  private settingTab: FantasyNotesSettingTab | null = null;
  private statusEl: HTMLElement | null = null;

  async onload(): Promise<void> {
    this.settings = readSettings(await this.loadData());
    this.settingTab = new FantasyNotesSettingTab(this.app, this);
    this.addSettingTab(this.settingTab);
    this.addRibbonIcon("refresh-cw", "Sync Sleeper leagues", () => void this.syncNow());
    this.addCommand({ id: "sync-now", name: "Sync now", callback: () => void this.syncNow() });
    this.addCommand({ id: "recreate-base", name: "Recreate base (keeps the old one as a copy)", callback: () => void this.recreateBase() });
    // The status bar exists only on desktop; on mobile the last sync time is in settings.
    this.statusEl = this.addStatusBarItem();
    this.showLastSync();
  }

  /** The API client, made on first use. */
  sleeper(): SleeperClient {
    return (this.client ??= new SleeperClient());
  }

  /** The player database cache, kept in players.json in the plugin's folder, made on first use. */
  private playerCache(): PlayerCache {
    if (!this.players) {
      const adapter = this.app.vault.adapter;
      const path = `${this.manifest.dir ?? `${this.app.vault.configDir}/plugins/${this.manifest.id}`}/players.json`;
      this.players = new PlayerCache({
        read: async () => ((await adapter.exists(path)) ? adapter.read(path) : null),
        write: (text) => adapter.write(path, text),
      });
    }
    return this.players;
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }

  openPicker(): void {
    if (!this.settings.userId) {
      new Notice("Check your Sleeper username first.");
      return;
    }
    new LeaguePickerModal(this.app, this, () => this.settingTab?.refresh()).open();
  }

  async syncNow(): Promise<void> {
    // First run: send the user to whatever is missing.
    if (!this.settings.userId) {
      new Notice("Enter your Sleeper username in settings and press Check, then sync again.");
      const setting = (this.app as unknown as { setting?: SettingWindow }).setting;
      setting?.open();
      setting?.openTabById(this.manifest.id);
      return;
    }
    if (this.settings.leagues.length === 0) {
      new Notice("Choose the leagues to sync, then sync again.");
      this.openPicker();
      return;
    }
    const ran = await this.lock.run(async () => {
      this.statusEl?.setText("Sleeper: syncing…");
      const progress = new Notice("Syncing Sleeper leagues…", 0);
      try {
        const s = this.settings;
        const result = await runSync({ client: this.sleeper(), app: this.app, players: this.playerCache(), folder: s.folder, userId: s.userId, leagues: s.leagues });
        // Renewed leagues replace their old season in the settings (any edits made meanwhile are kept).
        if (result.renewals.length > 0) this.settings.leagues = applyRenewals(this.settings.leagues, result.renewals);
        this.settings.lastSync = Date.now();
        await this.saveSettings();
        progress.hide();
        // A notice with errors stays until it's dismissed, so they can be read.
        new Notice(syncNotice(result), result.errors.length > 0 ? 0 : 8000);
      } finally {
        progress.hide();
        this.showLastSync();
        this.settingTab?.refresh();
      }
    });
    if (!ran) new Notice("Sync already running.");
  }

  private async recreateBase(): Promise<void> {
    try {
      const { file, kept } = await recreateBase(this.app, this.settings.folder);
      await this.app.workspace.getLeaf(false).openFile(file);
      new Notice(`Wrote a fresh ${file.path}.${kept ? ` The old one is now ${kept}.` : ""}`);
    } catch (e) {
      new Notice(`Couldn't recreate the base: ${errorText(e)}`);
    }
  }

  private showLastSync(): void {
    this.statusEl?.setText(`Sleeper: ${this.settings.lastSync === null ? "not synced yet" : `synced ${formatSyncTime(this.settings.lastSync)}`}`);
  }
}
