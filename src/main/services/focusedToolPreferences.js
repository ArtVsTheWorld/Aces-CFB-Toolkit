import path from 'node:path';
import ToolkitDynastyIdentity from '../../shared/dynastyIdentity.cjs';
import InstalledEquipmentSources from '../../shared/installedEquipmentSources.cjs';
import { validatePresetConfiguration } from './toolPresets.js';

export function preferencesScope(save) {
  if (!save?.schema?.supported) return null;
  if (ToolkitDynastyIdentity.validDynastyId(save.dynastyId)) return ToolkitDynastyIdentity.dynastyKey(save.dynastyId);
  if (typeof save.fingerprint !== 'string' || !/^[0-9a-f]{64}$/i.test(save.fingerprint)) return null;
  const resolved = path.resolve(save.path);
  return 'cfb27-file:' + (process.platform === 'win32' ? resolved.toLowerCase() : resolved) + ':' + save.fingerprint;
}

const saveScopedId = id => /(?:team|included|excluded|skipped|donor)|(?:boost|commentary|db-protected|nil|dna)-players|^jersey-custom-json$|^mapper-rules$|^force-(?:week|game)$/i.test(id);

function validateLastUsedConfiguration(configuration, toolId, scopeKey = null) {
  const validated = validatePresetConfiguration(configuration, toolId);
  const allowedFields = new Set(['version', 'values', 'jerseyMode', ...(scopeKey ? ['saveScope', 'teamSelections'] : [])]);
  if (Object.keys(validated).some(key => !allowedFields.has(key))) throw new Error('Invalid remembered settings.');
  for (const id of Object.keys(validated.values)) {
    if (!/^[a-z0-9][a-z0-9_-]*$/i.test(id) || /^(?:plan|preview-|active-save|confirmed-conflict)|(?:plan-id|planid|actiontoken)$/i.test(id)) throw new Error('Invalid remembered settings.');
    if (saveScopedId(id) !== Boolean(scopeKey)) throw new Error('Player and team settings must belong to a verified save.');
  }
  return validated;
}

export class FocusedToolPreferences {
  constructor(settings) {
    this.settings = settings;
  }
  setInstalled(value) {
    const confirmed = InstalledEquipmentSources.confirmSetup(value);
    const installed = confirmed.ace ? { ...confirmed, ace162Confirmed: true } : confirmed;
    const current = this.settings.get();
    const previous = current.previousEquipmentInstallation ?? current.installedEquipmentSources;
    const snapshot = InstalledEquipmentSources.setupStatus(previous).removed.length ? previous : null;
    this.settings.update({ installedEquipmentSources: installed, previousEquipmentInstallation: snapshot });
    return installed;
  }
  save({ toolId, configuration, scopeKey, scoped }, activeScope) {
    if (scopeKey != null && scopeKey !== activeScope) throw new Error('The selected save changed before its settings were remembered.');
    const global = validateLastUsedConfiguration(configuration, toolId);
    const lastUsed = this.settings.get().toolLastUsed ?? {};
    const previous = lastUsed[toolId];
    const scopes = new Map(Object.entries(previous?.scopes ?? {}));
    if (scoped != null) {
      if (!scopeKey) throw new Error('Select a verified save before remembering its player settings.');
      const validated = validateLastUsedConfiguration(scoped, toolId, scopeKey);
      if (validated.saveScope !== scopeKey) throw new Error('Select a matching save before remembering its player settings.');
      scopes.delete(scopeKey);
      scopes.set(scopeKey, validated);
      while (scopes.size > 6) scopes.delete(scopes.keys().next().value);
    }
    const saved = { configuration: global, scopes: Object.fromEntries(scopes) };
    this.settings.update({ toolLastUsed: { ...lastUsed, [toolId]: saved } });
    return saved;
  }
  reset(toolId) {
    const { toolLastUsed, retiredToolDefaults } = this.settings.get();
    delete toolLastUsed[toolId];
    this.settings.update({ toolLastUsed, retiredToolDefaults: { ...retiredToolDefaults, [toolId]: true } });
  }
}
