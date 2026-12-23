import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow, dialog, ipcMain, nativeImage, screen, shell } from "electron";
import electronUpdater from "electron-updater";
import {RollbackService} from './services/rollback.js';
import {UpdatePrompts} from './services/updatePrompts.js';
import { UpdateService, updateAvailability } from "./services/updates.js";
import { IPC, RUN_MODES } from "../shared/contracts.js";
import { displayAppVersion } from "../shared/appVersion.js";
import { getTool, registrySnapshot } from "../shared/toolRegistry.js";
import {ToolWorkerClient} from './services/toolWorkerClient.js';
import { validateReportLocation } from "./services/reportLocations.js";
import { exportDiscordReport } from "./services/discordReport.js";
import { appPaths, commentaryMapPath, schemaDirectory, schemaPath } from "./services/paths.js";
import { SUPPORTED_SCHEMAS } from "./services/save.js";
import { SettingsStore, normalizeAccentColor, validateRatingsDisplay, validateTeamAccent } from "./services/settings.js";
import { validatePresetConfiguration, ToolPresets } from "./services/toolPresets.js";
import { FocusedToolPreferences, preferencesScope } from "./services/focusedToolPreferences.js";
import InstalledEquipmentSources from "../shared/installedEquipmentSources.cjs";
import { AppLogger } from "./services/logger.js";
import { ReportService } from "./services/reports.js";
import { HistoryStore } from "./services/history.js";
import {DynastyProfiles} from "./services/dynastyProfiles.js";
import dynastyIdentity from "../shared/dynastyIdentity.cjs";
const {validDynastyId}=dynastyIdentity;
import { saveTeamArtwork, teamArtworkKey } from "./services/teamArtwork.js";
import { validateSavePath } from "./services/files.js";
import {chooseGameSave,validatePickedSaveName} from './services/savePicker.js';
import { executableToolIds, getToolHandler } from "./tools/handlers.js";
import { saveCustomMatchupModel } from "./services/customMatchupModel.js";

const dirname = path.dirname(fileURLToPath(import.meta.url));
const ownsInstance = !app.isPackaged || process.argv.includes("--smoke-test") || app.requestSingleInstanceLock();
if (!ownsInstance) app.quit();
app.on("second-instance", () => {
  const window = BrowserWindow.getAllWindows()[0];
  if (window) { if (window.isMinimized()) window.restore(); window.show(); window.focus(); }
});
let settings;
let logger;
let paths;
let reports;
let history;
let toolWorker;
let backgroundReadWorker;
let recoveryTimer;
let recoveryRunning=false;
let closing=false;
let selectingSaves=0;
let sessionActiveSave = null;
let activePreferencesScope = null;
let activeSaveFingerprint = null;
const preparedSaveFingerprints = new Map();
const previewSourceSetups = new Map();
let activeSaveGeneration=0;
let dynastyProfiles;
let updates, rollback;
const updatePrompts=new UpdatePrompts();
let activeToolOperations = 0;
let updateCheckStarted = false;

async function toolOperation(action) {
  if (rollback.installing) throw Error("Finish rolling back the Toolkit before running a tool.");
  updates.assertCanRun();
  activeToolOperations++;
  try { return await action(); }
  finally { activeToolOperations--; void updates.offer(); }
}

function reportToolWorkerFailure() {
  preparedSaveFingerprints.clear();
  previewSourceSetups.clear();
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send(IPC.workerSessionLost, sessionActiveSave);
  }
}

function initializeUpdates() {
  const focusedPreview = app.getName() === "Ace's CFB Toolkit Focused Preview";
  const disabledReason = focusedPreview ? "Updates are disabled in the focused preview." : updateAvailability({
    packaged: app.isPackaged,
    platform: process.platform,
    portable: Boolean(process.env.PORTABLE_EXECUTABLE_DIR || process.env.PORTABLE_EXECUTABLE_FILE),
    configured: fs.existsSync(path.join(process.resourcesPath, "app-update.yml")),
  });
  rollback = new RollbackService({
    currentVersion:app.getVersion(), directory:path.join(app.getPath('downloads'),'CFB Toolkit'),
    allowInstall:!disabledReason, launch:file=>shell.openPath(file), quit:()=>app.quit(),
    busy:()=>activeToolOperations>0 || selectingSaves>0 || updates.installing || updates.downloading || closing
  });
  updates = new UpdateService({
    updater: disabledReason ? null : electronUpdater.autoUpdater, currentVersion: app.getVersion(), disabledReason,
    savedNotes:settings.get().updateNotes,lastSeenRelease:settings.get().lastSeenRelease,
    persistNotes:updateNotes=>settings.update({updateNotes}),acknowledge:lastSeenRelease=>settings.update({lastSeenRelease,updateNotes:null}),
    emit: status => { for (const window of BrowserWindow.getAllWindows()) if (!window.isDestroyed()) window.webContents.send(IPC.updateStatus, status); },
    log: (level, event, details) => logger.write(level, event, details),
    busy: () => activeToolOperations > 0 || rollback.installing || Boolean(rollback.transfer),
    prompt: (kind,status)=>updatePrompts.request(BrowserWindow.getAllWindows().find(window=>!window.isDestroyed()),kind,status)
  });
}

const readSave = (savePath,onProgress,activate=false)=>toolWorker.request('snapshot',{savePath,schemaDirectory:schemaDirectory(),activate},onProgress);
const saveInfo = async (savePath,onProgress,activate=false) => {
  if(!savePath)return null;
  const exists=fs.existsSync(savePath),snapshot=exists?await readSave(savePath,onProgress,activate):null,schema=snapshot?.schema??null,dynastyId=snapshot?.dynastyId??null;
  return {path:savePath,name:path.basename(savePath),exists,modifiedAt:exists?fs.statSync(savePath).mtime.toISOString():null,schema,dynastyId,fingerprint:snapshot?.fingerprint??null};
};

function scheduleProfileRecovery(){
  clearTimeout(recoveryTimer);if(closing)return;
  recoveryTimer=setTimeout(async()=>{
    if(recoveryRunning)return;
    if(selectingSaves||activeToolOperations){scheduleProfileRecovery();return;}
    recoveryRunning=true;
    try{
      await dynastyProfiles.migrateHistory();
      if(!closing&&sessionActiveSave){const id=await recoverIdentity(sessionActiveSave);await dynastyProfiles.prepare(id);}
      if(!closing)for(const window of BrowserWindow.getAllWindows())if(!window.isDestroyed())window.webContents.send('dynasty:profiles-changed');
    }catch(error){if(!closing)logger.write('error','dynasty-background-recovery-failed',{message:error.message});}
    finally{recoveryRunning=false;}
  },1200);recoveryTimer.unref();
}

async function recoverIdentity(savePath){
  // Yield between old saves; background work never enters the tool queue.
  while(!closing&&(selectingSaves||activeToolOperations))await new Promise(resolve=>setTimeout(resolve,150));
  if(closing)return null;
  return backgroundReadWorker.request('identity',{savePath,schemaDirectory:schemaDirectory()});
}

const assertToolSaveCompatibility = async (toolId, savePath) => {
  validatePickedSaveName(savePath,toolId);
  const schema = await toolWorker.request('inspect', {savePath,schemaDirectory:schemaDirectory()});
  if (!schema.supported) throw new Error(schema.error);
  if(schema.kind==='roster'&&!['roster-generator','home'].includes(toolId))throw new Error('This is a Play Now roster file. Select Roster Generator, or choose a Dynasty save for this tool.');
  if (toolId === "automatic-force-win" && /-AUTOSAVE/i.test(path.basename(savePath))) throw new Error("Smart Force Win does not support autosaves because their schedule/game data can differ from a manual save. Select a manual Dynasty save for this tool.");
  return schema;
};

function createWindow() {
  const saved = settings.get().window;
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workAreaSize;
  const minimumWidth = Math.min(640, area.width), minimumHeight = Math.min(440, area.height);
  const window = new BrowserWindow({
    title: app.getName(),
    width: Math.min(area.width, Math.max(minimumWidth, Number(saved?.width) || 1380)),
    height: Math.min(area.height, Math.max(minimumHeight, Number(saved?.height) || 860)),
    minWidth: minimumWidth, minHeight: minimumHeight,
    backgroundColor: settings.get().theme === "dark" ? "#141417" : "#f5f5f8", show: false,
    webPreferences: { preload: path.join(dirname, "preload.cjs"), contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true }
  });
  window.webContents.setWindowOpenHandler(({ url }) => { if (url === "https://github.com/ArtVsTheWorld/Aces-CFB-Toolkit") void shell.openExternal(url); return { action: "deny" }; });
  window.removeMenu();
  window.loadFile(path.join(dirname, "..", "renderer", "index.html"));
  window.once("ready-to-show", () => {
    window.show();
    if (!updateCheckStarted) { updateCheckStarted = true; setTimeout(() => void updates.check(), 3000).unref(); }
  });
  let resizeTimer;
  window.on("resize", () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { const [width, height] = window.getSize(); settings.update({ window: { width, height } }); }, 300); });
  return window;
}

function registerIpc() {
  const progressFor = (event, request) => update => {
    if (!event.sender.isDestroyed() && typeof request?.operationId === 'string') event.sender.send(IPC.toolProgress, {operationId:request.operationId, ...update});
  };
  ipcMain.handle(IPC.clearQuickstartMemory,async(event,request)=>toolOperation(async()=>{if(!sessionActiveSave)throw Error('Select an Active Save first.');const savePath=validateSavePath(sessionActiveSave),schema=await assertToolSaveCompatibility('equipment-quickstart',savePath);return toolWorker.request('clearMemory',{savePath,schemaPath:schema.path},progressFor(event,request));}));
  ipcMain.handle(IPC.clearAnimationMemory,async(_event,request)=>toolOperation(async()=>{
    if(!sessionActiveSave)throw Error('Select an Active Save first.');
    if(request.savePath!==sessionActiveSave)throw Error('The active save changed. Open Player DNA again before clearing Animation Memory.');
    const savePath=validateSavePath(sessionActiveSave),expectedSaveFingerprint=activeSaveFingerprint;
    const schema=await assertToolSaveCompatibility('player-dna',savePath);
    if(sessionActiveSave!==savePath||!expectedSaveFingerprint)throw Error('Refresh the active save before clearing Animation Memory.');
    return toolWorker.request('clearAnimationMemory',{savePath,schemaPath:schema.path,expectedSaveFingerprint});
  }));
  ipcMain.handle(IPC.respondUpdatePrompt,(event,request)=>updatePrompts.respond(event.sender,request));
  ipcMain.handle(IPC.rollbackList, () => rollback.list());
  ipcMain.handle(IPC.rollbackCancel, () => rollback.cancel());
  ipcMain.handle(IPC.rollbackDownload, async (event,version) => {
    if (updates.installing || updates.downloading) throw Error('Wait for the current update to finish.');
    return rollback.download(version,percent=>{
      if (!event.sender.isDestroyed()) event.sender.send(IPC.rollbackProgress, percent);
    });
  });
  ipcMain.handle(IPC.rollbackReveal, (_event,version)=>{
    const target=rollback.ready.get(version);
    if (!target) throw Error('Download the installer first.');
    shell.showItemInFolder(target);
  });
  ipcMain.handle(IPC.rollbackInstall, (_event,version)=>rollback.install(version));
  ipcMain.handle(IPC.getUpdateStatus, () => updates.snapshot());
  ipcMain.handle(IPC.acknowledgeRelease,(_event,version)=>updates.acknowledgeRelease(version));
  ipcMain.handle(IPC.checkUpdates, () => updates.check());
  ipcMain.handle(IPC.downloadUpdate, () => updates.download());
  ipcMain.handle(IPC.installUpdate, () => updates.install());
  const presets = new ToolPresets(settings);
  const preferences = new FocusedToolPreferences(settings);
  const installedSources = () => InstalledEquipmentSources.confirmedSetup(settings.get().installedEquipmentSources);
  let installedSetupRevision = 0;
  ipcMain.handle(IPC.setInstalledEquipmentSources, (_event, value) => {
    const before = InstalledEquipmentSources.setupStatus(settings.get().installedEquipmentSources);
    const installed = preferences.setInstalled(value);
    if (!before.confirmed || JSON.stringify(installed) !== JSON.stringify(before.active)) {
      installedSetupRevision++;
      previewSourceSetups.clear();
    }
    return installed;
  });
  ipcMain.handle(IPC.saveToolLastUsed, (_event, request) => {
    if (!getTool(request?.toolId)) throw new Error("Unknown tool.");
    return preferences.save(request, activePreferencesScope);
  });
  ipcMain.handle(IPC.resetToolLastUsed, (_event, toolId) => {
    if (!getTool(toolId)) throw new Error("Unknown tool.");
    return preferences.reset(toolId);
  });
  ipcMain.handle(IPC.setToolDefault, (_event, request) => { if (!getTool(request?.toolId)) throw new Error("Unknown tool."); const values = { ...(settings.get().toolDefaults ?? {}) }; if (request.configuration === null) delete values[request.toolId]; else values[request.toolId] = validatePresetConfiguration(request.configuration, request.toolId); return settings.update({ toolDefaults: values }); });
  ipcMain.handle(IPC.presetTransfer, async (_event, request) => {
    if (!getTool(request?.toolId)) throw new Error("Unknown tool.");
    if (request.action === "read") { const chosen = await dialog.showOpenDialog({ title: "Import Toolkit Preset", properties: ["openFile"], filters: [{ name: "Toolkit Preset", extensions: ["json"] }] }); if (chosen.canceled) return null; const file = chosen.filePaths[0]; if (fs.statSync(file).size > 260000) throw new Error("Preset file is too large."); const input = JSON.parse(fs.readFileSync(file, "utf8")); if (input.format !== "aces-cfb-toolkit-preset" || input.toolId !== request.toolId) throw new Error("This preset belongs to another tool or is not a Toolkit preset."); return { name: String(input.name ?? "Imported Preset").slice(0, 80), configuration: validatePresetConfiguration(input.configuration, request.toolId) }; }
    if (request.action !== "export") throw new Error("Unknown preset action.");
    const configuration = validatePresetConfiguration(request.configuration, request.toolId); const chosen = await dialog.showSaveDialog({ title: "Export Toolkit Preset", defaultPath: "Toolkit-Preset.json", filters: [{ name: "Toolkit Preset", extensions: ["json"] }] }); if (chosen.canceled) return null; fs.writeFileSync(chosen.filePath, JSON.stringify({ format: "aces-cfb-toolkit-preset", toolId: request.toolId, name: String(request.name ?? "Preset"), configuration }, null, 2)); return chosen.filePath;
  });
  ipcMain.handle(IPC.savePreset, (_event, request) => { if (!getTool(request?.toolId)) throw new Error("Unknown tool."); return presets.save(request); });
  ipcMain.handle(IPC.deletePreset, (_event, request) => { if (!getTool(request?.toolId)) throw new Error("Unknown tool."); return presets.delete(request); });
  ipcMain.handle(IPC.bootstrap, async () => ({ app: { name: app.getName(), version: displayAppVersion(app.getVersion()), schemas: SUPPORTED_SCHEMAS.map(schema => schema.version) }, registry: registrySnapshot(), settings: settings.get(), activeSave: await saveInfo(sessionActiveSave), paths: { reports: paths.reports, logs: paths.logs } }));
  ipcMain.handle(IPC.chooseSave, (_event,purpose)=>chooseGameSave(dialog,purpose));
  ipcMain.handle(IPC.chooseFile, async () => { const result = await dialog.showOpenDialog({ title: "Select a file", properties: ["openFile"], filters: [{ name: "All files", extensions: ["*"] }, { name: "Text files", extensions: ["txt"] }] }); return result.canceled ? null : result.filePaths[0]; });
  ipcMain.handle(IPC.setActiveSave, async (event,request)=>{
    const activeSave=validateSavePath(validatePickedSaveName(typeof request==='string'?request:request?.savePath,request?.toolId)),generation=++activeSaveGeneration;
    selectingSaves++;
    try{
    const info=await saveInfo(activeSave,progressFor(event,request),true);
    if(generation!==activeSaveGeneration)throw Error('Another save was selected.');
    const current=settings.get(),recentSaves=[activeSave,...current.recentSaves.filter(item=>item!==activeSave)].slice(0,8);
    sessionActiveSave=activeSave;activePreferencesScope=preferencesScope(info);activeSaveFingerprint=info.fingerprint;preparedSaveFingerprints.clear();info.preferencesScope=activePreferencesScope;settings.update({activeSave:null,recentSaves});dynastyProfiles.prepareKnown(info.dynastyId,activeSave);scheduleProfileRecovery();logger.write('info','active-save-selected',{savePath:activeSave,dynastyId:info.dynastyId});return info;
    }finally{selectingSaves--;}
  });
  ipcMain.handle(IPC.clearActiveSave, () => { sessionActiveSave = null;activePreferencesScope = null;activeSaveFingerprint = null;preparedSaveFingerprints.clear();activeSaveGeneration++; settings.update({ activeSave: null }); void toolWorker.request('clearPreparation',{}).catch(()=>{});return null; });
  ipcMain.handle(IPC.updateReadingSize, (_event, value) => { if (!["standard", "large", "extra"].includes(value)) throw new Error("Choose Standard, Large, or Extra Large text."); return settings.update({ textSize: value }); });
  ipcMain.handle(IPC.updateRatingsDisplay, (_event, value) => settings.update({ratingsDisplay: validateRatingsDisplay(value)}));
  ipcMain.handle(IPC.updateTheme, (_event, theme) => { if (!["light", "dark"].includes(theme)) throw new Error("Theme must be light or dark."); return settings.update({ theme }); });
  ipcMain.handle(IPC.updateAccent, (_event, color) => settings.update({ accentColor: normalizeAccentColor(color) }));
  ipcMain.handle(IPC.updateTeamAccent, (_event, enabled) => settings.update({ useTeamAccent: validateTeamAccent(enabled) }));
  ipcMain.handle(IPC.updateBaseColor, (_event,color)=>settings.update({baseColor:normalizeAccentColor(color)}));
  ipcMain.handle(IPC.homeContext, async (event, request) => {
    if(!sessionActiveSave)return null;const savePath=sessionActiveSave;
    const {schema,context,contextError}=await readSave(savePath,progressFor(event,request));
    if(!schema.supported)throw Error(schema.error);
    if(!context)throw Error(contextError||'Home information is unavailable for this save.');
    dynastyProfiles.prepareKnown(context.dynastyId,savePath);
    return {...context,artwork:dynastyProfiles.readArtwork(context.dynastyId,context.teams.map(team=>team.name)),legacyArtworkAvailable:validDynastyId(context.dynastyId)&&dynastyProfiles.canImportLegacy()};
  });
  ipcMain.handle(IPC.saveCustomMatchupModel, (_event, model) => saveCustomMatchupModel(settings, model));
  ipcMain.handle(IPC.homeLines, async (event, request) => {
    if (!sessionActiveSave) throw new Error("Select an Active Dynasty first.");
    const savePath = validateSavePath(sessionActiveSave);
    const {schema}=await readSave(savePath);
    if(!schema.supported)throw Error(schema.error);
    return backgroundReadWorker.request('lines', { savePath, schemaPath: schema.path, modelProfile: request?.modelProfile, customModel: settings.get().customMatchupModel }, progressFor(event,request));
  });
  const artworkContext=async request=>{
    if(!sessionActiveSave)throw Error('Select an Active Dynasty first.');
    const savePath=sessionActiveSave,generation=activeSaveGeneration,kind=request?.kind,teamName=String(request?.teamName??'');
    const {schema,context,contextError}=await readSave(savePath);if(!schema.supported)throw Error(schema.error);if(!context)throw Error(contextError||'Team artwork is unavailable for this save.');
    if(generation!==activeSaveGeneration||savePath!==sessionActiveSave)throw Error('The Active Dynasty changed. Choose artwork again.');
    if(!validDynastyId(context.dynastyId))throw Error('This file has no supported dynasty identifier for custom team artwork.');
    if(request?.dynastyId!=null&&request.dynastyId!==context.dynastyId)throw Error('The Active Dynasty changed. Choose artwork again.');
    dynastyProfiles.prepareKnown(context.dynastyId,savePath);
    return {savePath,generation,kind,teamName,context,schema};
  };
  const checkArtworkContext=scope=>{if(scope.generation!==activeSaveGeneration||scope.savePath!==sessionActiveSave)throw Error('The Active Dynasty changed. Choose artwork again.');};
  ipcMain.handle(IPC.chooseTeamArtwork,async(_event,request)=>{
    const scope=await artworkContext(request),{kind,teamName,context}=scope;
    if(!['logo','header'].includes(kind)||!context.teams.some(team=>team.name===teamName))throw Error('Choose a team from the Active Dynasty.');
    const chosen=await dialog.showOpenDialog({title:kind==='logo'?'Select a 1024 × 1024 team logo':'Select a team header image',properties:['openFile'],filters:[{name:'Images',extensions:['png','jpg','jpeg','webp']}]});
    if(chosen.canceled)return null;checkArtworkContext(scope);
    const currentId=(await readSave(scope.savePath)).dynastyId;checkArtworkContext(scope);
    if(currentId!==context.dynastyId)throw Error('The dynasty in this file changed. Select the save again.');
    const saved=saveTeamArtwork({dataDirectory:paths.data,teamName,kind,sourcePath:chosen.filePaths[0],nativeImage,dynastyId:context.dynastyId});
    dynastyProfiles.setArtwork(context.dynastyId,teamArtworkKey(teamName),kind,saved.path);
    return {teamName,kind,image:saved.dataUrl,dynastyId:context.dynastyId};
  });
  ipcMain.handle(IPC.clearTeamArtwork,async(_event,request)=>{
    const scope=await artworkContext(request),{kind,teamName,context}=scope;checkArtworkContext(scope);
    if(!['logo','header'].includes(kind)||!context.teams.some(team=>team.name===teamName))throw Error('Choose a team from the Active Dynasty.');
    dynastyProfiles.setArtwork(context.dynastyId,teamArtworkKey(teamName),kind,null);
    return {teamName,kind,image:null,dynastyId:context.dynastyId};
  });
  ipcMain.handle(IPC.importLegacyTeamArtwork,async(_event,request)=>{
    const scope=await artworkContext(request);checkArtworkContext(scope);dynastyProfiles.importLegacy(scope.context.dynastyId);return true;
  });
  ipcMain.handle(IPC.prepareEquipmentDonors, async (event, request) => toolOperation(() => toolWorker.request('donors', { savePath: validatePickedSaveName(request?.savePath,'equipment-donor'), schemaPath: schemaPath() }, progressFor(event,request))));
  ipcMain.handle(IPC.prepareTool, async (event, request) => toolOperation(async () => {
    const tool = getTool(request?.toolId); const handler = getToolHandler(request?.toolId);
    if(tool?.status==='maintenance')throw new Error(tool.description);
    if (!tool || tool.status !== "available" || !handler?.prepare) return {};
    const savePath = validateSavePath(request.savePath || sessionActiveSave);
    const inSession = savePath === sessionActiveSave;
    const generation = activeSaveGeneration;
    const installed = InstalledEquipmentSources.equipmentTools.includes(tool.id) ? installedSources() : null;
    const schema = await assertToolSaveCompatibility(tool.id, savePath);
    if (inSession && (generation !== activeSaveGeneration || savePath !== sessionActiveSave)) throw new Error('The selected save changed while preparing this tool. Reopen the tool.');
    const options = InstalledEquipmentSources.prepareOptions(tool.id, request.options ?? {}, installed);
    const analysis = tool.id === 'commentary-id' && Object.hasOwn(options, 'showAll');
    const expectedSaveFingerprint = inSession
      ? analysis ? preparedSaveFingerprints.get(tool.id) ?? activeSaveFingerprint : activeSaveFingerprint
      : null;
    const prepared = await toolWorker.request('prepare', {toolId:tool.id, savePath, options, expectedSaveFingerprint, schemaPath:schema.path, defaultMapPath:commentaryMapPath()}, progressFor(event,request));
    if (inSession && (generation !== activeSaveGeneration || savePath !== sessionActiveSave)) throw new Error('The selected save changed while preparing this tool. Reopen the tool.');
    if (inSession) preparedSaveFingerprints.set(tool.id, prepared.preparedSaveFingerprint);
    return prepared;
  }));
  ipcMain.handle(IPC.searchPreview, (_event, request) => toolWorker.request('search', request));
  ipcMain.handle(IPC.mapperTargets, (_event, request) => toolWorker.request('mapperTargets', {...request,savePath:validateSavePath(request?.savePath||sessionActiveSave)}));
  ipcMain.handle(IPC.runTool, async (event, request) => toolOperation(async () => {
    const tool = getTool(request?.toolId);
    const handler = getToolHandler(request?.toolId);
    if(tool?.status==='maintenance')throw new Error(tool.description);
    if (!tool || tool.status !== "available" || !handler?.run) throw new Error("This tool has not been migrated yet.");
    if (!RUN_MODES.includes(request.mode)) throw new Error("Invalid run mode.");
    const confirmedDirect = request.confirmedDirect === true;
    if (confirmedDirect && (request.mode !== 'apply' || !['equipment-reset', 'nil-toggle'].includes(tool.id))) {
      throw new Error('This tool requires a reviewed preview before Apply.');
    }
    const buildsPlan = request.mode === 'preview' || confirmedDirect;
    const savePath = validateSavePath(request.savePath || sessionActiveSave);
    const generation = activeSaveGeneration;
    const schema = await assertToolSaveCompatibility(tool.id, savePath);
    if (generation !== activeSaveGeneration || sessionActiveSave && sessionActiveSave !== savePath) throw new Error('The selected save changed. Reopen the tool before running it.');
    const expectedSaveFingerprint = sessionActiveSave === savePath && buildsPlan
      ? preparedSaveFingerprints.get(tool.id) ?? activeSaveFingerprint : null;
    const modDependent = InstalledEquipmentSources.equipmentTools.includes(tool.id);
    const installed = modDependent ? installedSources() : null;
    const rosterTattooProtection = tool.id === 'roster-generator' &&
      InstalledEquipmentSources.setupStatus(settings.get().installedEquipmentSources).active.realTattoos;
    const checksInstalledSetup = modDependent || tool.id === 'roster-generator';
    const sourceRevision = installedSetupRevision;
    const sourceSignature = checksInstalledSetup && JSON.stringify([installed ?? rosterTattooProtection, sourceRevision]);
    const requestedOptions = request.options ?? {};
    if (confirmedDirect && Object.hasOwn(requestedOptions, 'cleanupSources')) throw Error('Review the selected mod cleanup before applying.');
    if (checksInstalledSetup && !buildsPlan && previewSourceSetups.get(requestedOptions.planId) !== sourceSignature) throw new Error("Installed equipment mods changed or this preview expired. Run Preview again.");
    if (tool.id === 'equipment-mapper' && requestedOptions.reviewPlanId && previewSourceSetups.get(requestedOptions.reviewPlanId) !== sourceSignature) throw new Error('Installed equipment mods changed or this conflict review expired. Run Preview again.');
    const options = buildsPlan ? InstalledEquipmentSources.previewOptions(tool.id, requestedOptions, installed) : requestedOptions;
    const runOptions = tool.id === 'roster-generator' && request.mode === 'preview'
      ? {...options,protectRealTattoos:rosterTattooProtection} : options;
    const runId = crypto.randomUUID();
    logger.write("info", "tool-started", { runId, toolId: tool.id, appVersion: app.getVersion(), mode: request.mode, savePath });
    try {
      const audit = { runId, appVersion: app.getVersion(), mode: request.mode, savePath, schemaVersion: schema.version };
      const {result, reviewAvailable, reviewError, appliedSaveFingerprint} = await toolWorker.request('run', {toolId:tool.id, savePath, mode:request.mode, confirmedDirect, options:runOptions, expectedSaveFingerprint, schemaPath:schema.path, defaultMapPath:commentaryMapPath(), audit}, progressFor(event,request));
      if (appliedSaveFingerprint && generation === activeSaveGeneration && savePath === sessionActiveSave) {
        activeSaveFingerprint = appliedSaveFingerprint;
        preparedSaveFingerprints.clear();
        activePreferencesScope = preferencesScope({ path: savePath, schema, dynastyId: result.dynastyId, fingerprint: appliedSaveFingerprint });
        result.appliedSaveInfo = { fingerprint: activeSaveFingerprint, preferencesScope: activePreferencesScope };
      }
      if (checksInstalledSetup && request.mode === "preview" && result.planId && sourceRevision === installedSetupRevision) {
        previewSourceSetups.set(result.planId, sourceSignature);
        while (previewSourceSetups.size > 24) previewSourceSetups.delete(previewSourceSetups.keys().next().value);
      }
      if (result.failure) logger.write("error", "tool-failed", { runId, toolId: tool.id, message: result.failure.message, backupPath: result.backupPath });
      else logger.write("info", "tool-completed", { runId, toolId: tool.id, status: result.status,dynastyId:result.dynastyId, outputPath: result.savePath, reportPath: result.reportPath, backupPath: result.backupPath, summary: result.historySummary });
      if (reviewError) logger.write("error", "review-snapshot-failed", {runId, toolId:tool.id, message:reviewError});
      const historyEntry = history.add({ id: runId, timestamp: new Date().toISOString(), toolId: tool.id, toolName: tool.name, appVersion: app.getVersion(), inputPath: result.savePath,dynastyId:result.dynastyId, mode: request.mode, status: result.status, summary: result.historySummary, backupPath: result.backupPath, reportPath: result.reportPath, reviewAvailable, logReference: runId });
      try { await toolWorker.request('pruneReviews', {ids:history.entries.map(entry => entry.id)}); }
      catch (error) { logger.write("error", "review-snapshot-prune-failed", { runId, message: error.message }); }
      return { ...result, executionId: historyEntry.id };
    } catch (error) { logger.write("error", "tool-failed", { runId, toolId: tool.id, message: error.message, stack: error.stack }); throw error; }
  }));
  ipcMain.handle(IPC.listReports, () => reports.list());
  ipcMain.handle(IPC.exportReport, async (event, target) => {
    const report = validateReportLocation(target, paths.reports);
    const window = BrowserWindow.fromWebContents(event.sender);
    const options = {
      title: 'Export CSV Report',
      defaultPath: path.join(app.getPath('documents'), path.basename(report)),
      filters: [{ name: 'CSV report', extensions: ['csv'] }]
    };
    const chosen = await (window ? dialog.showSaveDialog(window, options) : dialog.showSaveDialog(options));
    if (chosen.canceled || !chosen.filePath) return null;
    await fs.promises.copyFile(validateReportLocation(target, paths.reports), chosen.filePath);
    return chosen.filePath;
  });
  let exportingDiscordReport = false;
  ipcMain.handle(IPC.exportDiscordReport, async (event, target) => {
    if (exportingDiscordReport) throw new Error('Finish the current Discord export first.');
    validateReportLocation(target, paths.reports);
    exportingDiscordReport = true;
    try {
      const window = BrowserWindow.fromWebContents(event.sender);
      const options = {
        title: 'Choose a Folder for the Discord Export',
        defaultPath: app.getPath('documents'),
        properties: ['openDirectory', 'createDirectory']
      };
      const chosen = await (window ? dialog.showOpenDialog(window, options) : dialog.showOpenDialog(options));
      if (chosen.canceled || !chosen.filePaths?.[0]) return null;
      return await exportDiscordReport(target, paths.reports, chosen.filePaths[0]);
    } finally {
      exportingDiscordReport = false;
    }
  });
  ipcMain.handle(IPC.listHistory, () => history.list(250));
  ipcMain.handle(IPC.getHistory, (_event, id) => history.get(id));
  ipcMain.handle(IPC.getReview,async(event,request)=>{const entry=history.get(request?.id);if(!entry?.reviewAvailable)return null;const snapshot=await toolWorker.request('review',{id:request.id},progressFor(event,request));return snapshot?{...snapshot,dynastyArtwork:dynastyProfiles.readArtwork(entry.dynastyId,Object.keys(dynastyProfiles.profile(entry.dynastyId)))}:null;});
  ipcMain.handle(IPC.listLogs, () => logger.list());
  ipcMain.handle(IPC.clearLogs, () => { logger.clear(); return []; });
  ipcMain.handle(IPC.revealReport, (_event, target) => { const report = validateReportLocation(target, paths.reports); shell.showItemInFolder(report); return true; });
  ipcMain.handle(IPC.openPath, async (_event, target) => { if (typeof target !== "string" || !path.isAbsolute(target)) throw new Error("Invalid path."); const backupDirectory = sessionActiveSave ? path.join(path.dirname(sessionActiveSave), "Ace's CFB Toolkit Backups") : null; const allowed = [paths.logs, paths.reports, sessionActiveSave, backupDirectory].filter(Boolean).some(base => target === base || target.startsWith(`${base}${path.sep}`) || path.dirname(target) === path.dirname(base)); if (!allowed) throw new Error("That path is outside Ace's CFB Toolkit's approved locations."); const result = await shell.openPath(target); if (result) throw new Error(result); return true; });
}

app.whenReady().then(() => {
  if (!ownsInstance) return;
  paths = appPaths(); backgroundReadWorker=new ToolWorkerClient({}, {workerUrl:new URL('./services/saveReadWorker.js',import.meta.url)}); toolWorker=new ToolWorkerClient({memoryFile:path.join(paths.data,'equipment-quickstart-memory.json'),animationMemoryFile:path.join(paths.data,'player-dna-animation-memory.json'),reportsDirectory:paths.reports,reviewsDirectory:path.join(paths.data,'review-snapshots')}, {onFailure: reportToolWorkerFailure}); settings = new SettingsStore(paths.settings); settings.load(); logger = new AppLogger(paths.logs); reports = new ReportService(paths.reports); history = new HistoryStore(paths.history); history.load(); dynastyProfiles=new DynastyProfiles({settings,history,dataDirectory:paths.data,reportsDirectory:paths.reports,resolveIdentity:recoverIdentity,log:(event,error)=>logger.write('error',event,{message:error.message})});if(settings.get().activeSave)settings.update({activeSave:null}); initializeUpdates(); registerIpc();
  if (process.argv.includes("--smoke-test")) {
    const { tools } = registrySnapshot();
    const available = tools.filter(tool => tool.status === "available").map(tool => tool.id).sort();
    const uniqueIds = new Set(tools.map(tool => tool.id));
    const schemasPresent = SUPPORTED_SCHEMAS.every(schema => fs.existsSync(schemaPath(schema.version)));
    if (!available.length || uniqueIds.size !== tools.length ||
        JSON.stringify(available) !== JSON.stringify(executableToolIds().sort()) ||
        !schemasPresent || !fs.existsSync(commentaryMapPath())) process.exitCode = 1;
    app.quit();
    return;
  }
  createWindow(); app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
app.on('will-quit', () => { closing=true;clearTimeout(recoveryTimer);void toolWorker?.close();void backgroundReadWorker?.close(); });
