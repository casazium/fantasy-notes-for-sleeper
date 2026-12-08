import { Modal, Setting, type App } from "obsidian";
import type FantasyNotesPlugin from "./main";
import { loadPickerSeasons, lookupLeague, withTracked, type PickerSeason } from "./sleeper/account";
import type { TrackedLeague } from "./settingsData";

/**
 * Choose the leagues to track: the user's leagues for last season, this season and next, grouped by
 * season, plus an "Add league by ID or link" field for a league the list doesn't show (Sleeper leaves
 * a league out of its creator's list until its draft is done). Each change is saved at once.
 */
export class LeaguePickerModal extends Modal {
  private readonly plugin: FantasyNotesPlugin;
  private readonly onDone: () => void;
  private seasons: PickerSeason[] = [];
  private errors: string[] = [];
  private loading = true;
  private listEl: HTMLElement | null = null;

  constructor(app: App, plugin: FantasyNotesPlugin, onDone: () => void) {
    super(app);
    this.plugin = plugin;
    this.onDone = onDone;
  }

  onOpen(): void {
    this.setTitle("Choose leagues");
    const { contentEl } = this;
    contentEl.empty();
    this.listEl = contentEl.createDiv();
    this.drawList();
    this.drawAddById(contentEl.createDiv());
    new Setting(contentEl).addButton((b) => b.setButtonText("Done").setCta().onClick(() => this.close()));
    void this.load();
  }

  onClose(): void {
    this.contentEl.empty();
    this.listEl = null;
    this.onDone();
  }

  private async load(): Promise<void> {
    const r = await loadPickerSeasons(this.plugin.sleeper(), this.plugin.settings.userId);
    this.seasons = r.seasons;
    this.errors = r.errors;
    this.loading = false;
    this.drawList();
  }

  private drawList(): void {
    const el = this.listEl;
    if (!el) return;
    el.empty();
    if (this.loading) {
      el.createEl("p", { text: "Loading your leagues…" });
      return;
    }
    for (const e of this.errors) el.createEl("p", { cls: "mod-warning", text: e });
    for (const group of withTracked(this.seasons, this.plugin.settings.leagues)) {
      new Setting(el).setName(group.season ? `${group.season} season` : "Season unknown").setHeading();
      if (group.leagues.length === 0) el.createEl("p", { cls: "setting-item-description", text: "Sleeper lists no leagues for you this season." });
      for (const league of group.leagues) {
        new Setting(el).setName(league.name).setDesc(`ID ${league.id}`)
          .addToggle((t) => t.setValue(this.isTracked(league.id)).onChange((on) => void this.setTracked(league, on)));
      }
    }
  }

  private drawAddById(el: HTMLElement): void {
    let text = "";
    const result = el.createDiv();
    const lookUp = async () => {
      result.empty();
      result.createEl("p", { cls: "setting-item-description", text: "Looking up…" });
      const r = await lookupLeague(this.plugin.sleeper(), text);
      result.empty();
      if ("error" in r) {
        result.createEl("p", { cls: "mod-warning", text: r.error });
        return;
      }
      const found = new Setting(result).setName(r.league.name).setDesc(`${r.league.season || "Season unknown"} season · ID ${r.league.id}`);
      if (this.isTracked(r.league.id)) {
        found.addButton((b) => b.setButtonText("Already tracked").setDisabled(true));
      } else {
        found.addButton((b) => b.setButtonText("Add").setCta().onClick(async () => {
          await this.setTracked(r.league, true);
          b.setButtonText("Added").setDisabled(true);
        }));
      }
    };
    new Setting(el)
      .setName("Add league by ID or link")
      .setDesc("For a league the list doesn't show, such as one whose draft hasn't happened. Paste its ID, or its address from sleeper.com. Invite links don't work.")
      .addText((t) => {
        t.setPlaceholder("https://sleeper.com/leagues/…").onChange((v) => { text = v; });
        t.inputEl.addEventListener("keydown", (e) => { if (e.key === "Enter") void lookUp(); });
      })
      .addButton((b) => b.setButtonText("Look up").onClick(() => void lookUp()));
    el.appendChild(result);
  }

  private isTracked(id: string): boolean {
    return this.plugin.settings.leagues.some((l) => l.id === id);
  }

  private async setTracked(league: TrackedLeague, on: boolean): Promise<void> {
    const s = this.plugin.settings;
    s.leagues = s.leagues.filter((l) => l.id !== league.id);
    if (on) s.leagues.push({ ...league });
    await this.plugin.saveSettings();
    this.drawList();
  }
}
