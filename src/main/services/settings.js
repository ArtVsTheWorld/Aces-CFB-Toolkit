import fs from "node:fs";
import path from "node:path";
import ratingsDisplay from '../../shared/ratingsDisplay.cjs';

const defaults = Object.freeze({ textSize: "standard", ratingsDisplay: "numeric", toolDefaults: {}, retiredToolDefaults: {}, toolLastUsed: {}, installedEquipmentSources: null, activeSave: null, recentSaves: [], selectedPage: "home", theme: "dark", accentColor: null, useTeamAccent: true, baseColor: null, updateNotes: null, lastSeenRelease: null, teamArtwork: {}, dynastyArtwork: {}, legacyArtworkMigration: null, customMatchupModel: null, toolPresets: [], window: { width: 1380, height: 860 } });
export function validateRatingsDisplay(value) { if (!ratingsDisplay.modes.includes(value)) throw new Error('Choose a supported ratings display.'); return value; }
export function validateTeamAccent(value) { if (typeof value !== "boolean") throw new Error("Choose whether to use the team accent color."); return value; }
export function normalizeAccentColor(value) { if (value === null) return null; if (typeof value !== "string" || !/^#[0-9a-f]{6}$/i.test(value)) throw new Error("Choose a valid app color."); return value.toLowerCase(); }

export class SettingsStore {
  constructor(filePath) { this.filePath = filePath; this.value = { ...defaults }; }
  load() {
    try { this.value = { ...defaults, ...JSON.parse(fs.readFileSync(this.filePath, "utf8")) }; } catch { this.value = { ...defaults }; }
    this.value.toolLastUsed = {};
    this.value.ratingsDisplay = ratingsDisplay.normalize(this.value.ratingsDisplay);
    this.value.theme = this.value.theme === "light" ? "light" : "dark";
    this.value.useTeamAccent = this.value.useTeamAccent !== false;
    return this.value;
  }
  get() { return structuredClone(this.value); }
  rememberToolSettings(toolId, saved) {
    const toolLastUsed = { ...this.value.toolLastUsed };
    if (saved) toolLastUsed[toolId] = saved;
    else delete toolLastUsed[toolId];
    this.value = { ...this.value, toolLastUsed };
  }
  update(patch) {
    const next = { ...this.value, ...patch };
    const { toolLastUsed, ...persistent } = next;
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const temporary = `${this.filePath}.tmp`;
    fs.writeFileSync(temporary, `${JSON.stringify(persistent, null, 2)}\n`, "utf8");
    fs.renameSync(temporary, this.filePath);
    this.value = next;
    return this.get();
  }
}
