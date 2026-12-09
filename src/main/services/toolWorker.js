import {parentPort, workerData} from 'node:worker_threads';
import {getToolHandler} from '../tools/handlers.js';
import {prepareEquipmentDonors} from '../tools/equipment/donorSource.js';
import {planAudit, saveFingerprint, setPlanAudit, searchPlanRows, snapshotPlanRows,pagePlanResult} from '../tools/jersey/planStore.js';
import {QuickstartMemory, equipmentDynastyId} from './quickstartMemory.js';
import {openCfb27Save, inspectSaveSchema} from './save.js';
import {ReportService} from './reports.js';
import {ReviewSnapshots} from './reviewSnapshots.js';
import {cachedSaveSchema,readSaveMetadata,readToolHomeContext} from './saveMetadata.js';
import {readSeasonLines} from '../tools/forceWin/runner.js';
import {withToolProgress, toolProgress, progressRange} from './toolProgress.js';
import path from 'node:path';
import {readDynastyIdentity} from './dynastyIdentity.js';
import {clearMapperSession,queryMapperTargets} from '../tools/equipmentMapper/targets.js';
import {EquipmentSettingsCache} from './equipmentSettingsCache.js';

import {PreparationSession} from './preparationSession.js';
const preparation = new PreparationSession();
const memory = new QuickstartMemory(workerData.memoryFile);
const animationMemory = workerData.animationMemoryFile && new QuickstartMemory(workerData.animationMemoryFile,'Animation Memory');
const reports = new ReportService(workerData.reportsDirectory);
const reviews = new ReviewSnapshots(workerData.reviewsDirectory);
const equipmentSettings=new EquipmentSettingsCache(workerData.memoryFile);

function assertPreparedSave(payload, actualFingerprint) {
  if (payload.expectedSaveFingerprint && actualFingerprint !== payload.expectedSaveFingerprint) {
    throw new Error(payload.confirmedDirect ? 'The save changed. Refresh the active save before applying.' :
      'The save changed after these settings were prepared. Refresh the save before previewing.');
  }
}

async function execute(action, payload) {
  const context = {...payload, quickstartMemory:memory, animationMemory};
  if (action === 'inspect') return cachedSaveSchema(payload.savePath, payload.schemaDirectory) ??
    inspectSaveSchema(payload.savePath, payload.schemaDirectory);
  if (action === 'snapshot') {
    if (payload.activate) {
      preparation.clear();
      clearMapperSession();
    }
    return readSaveMetadata(payload.savePath,payload.schemaDirectory,payload.activate
      ? {onParsed:(...parsed)=>preparation.prime(...parsed)} : undefined);
  }
  if (action === 'clearPreparation') {
    preparation.clear();
    clearMapperSession();
    return null;
  }
  if (action === 'identity') return readDynastyIdentity(payload.savePath,payload.schemaDirectory??path.dirname(payload.schemaPath));
  if (action === 'prepare') {
    try {
      return await preparation.prepare(payload, current => equipmentSettings.read(payload, async () => {
        const prepared = await progressRange(0, 80, () => getToolHandler(payload.toolId)?.prepare?.({...context, preparation:current}) ?? {});
        toolProgress(82, 'Preparing team options…');
        const home = await progressRange(82, 94, () => readToolHomeContext(payload.savePath, payload.schemaPath, current)).catch(() => null);
        if (!home) return prepared;
        const controlled = new Map([...(prepared.userControlledTeams ?? []), ...(home.controlledTeams ?? [])].map(team => [team.name ?? team, team]));
        return {...prepared, userControlledTeams:[...controlled.values()]};
      }, () => toolProgress(94,'Using current player and team settings…'), current), {includeFingerprint: true});
    } catch (error) {
      if (payload.toolId === 'equipment-mapper') clearMapperSession();
      throw error;
    }
  }
  if (action === 'run') {
    if (payload.mode === 'apply') preparation.clear();
    const handler = getToolHandler(payload.toolId);
    if (!handler?.run) throw new Error('This tool has not been migrated yet.');
    const previous = payload.mode === 'apply' && payload.options?.planId ? planAudit(payload.options.planId) : null;
    const {dynastyId, fingerprint} = await readSaveMetadata(payload.savePath, path.dirname(payload.schemaPath), {identityOnly: true});
    if (payload.mode === 'preview' || payload.confirmedDirect) assertPreparedSave(payload, fingerprint);
    if(payload.mode==='apply'&&previous?.dynastyId!=null&&previous.dynastyId!==dynastyId)throw Error('The save changed after Preview: it belongs to a different dynasty. Run Preview again.');
    const audit = {...payload.audit,dynastyId, options:previous?.options ?? payload.options ?? {}, previewRunId:previous?.runId ?? null};
    let generated, directBackup = null;
    const recordBackup = path => { directBackup = path; };
    try {
      const runReports = reports.forRun(audit);
      if (payload.confirmedDirect) {
        const plan = await progressRange(0, 60, () => handler.run({...context, mode:'preview', reports:{create:() => null}}));
        assertPreparedSave(payload, saveFingerprint(payload.savePath));
        generated = await progressRange(60, 93, () => handler.run({...context, options:{planId:plan.planId}, reports:runReports, recordBackup}));
      } else {
        generated = await progressRange(0, 93, () => handler.run({...context,reports:runReports}));
      }
    } catch (error) {
      if (!payload.confirmedDirect) throw error;
      // Both direct tools create their backup before attempting a write.
      generated = {
        resultKind:payload.toolId, mode:'apply', status:'failed', savePath:payload.savePath,
        backupPath:directBackup, reportPath:null, historySummary:[],
        failure:{message:error?.message ?? String(error), writeMayHaveStarted:Boolean(directBackup)}
      };
    } finally {
      preparation.retain();
      if (payload.mode === 'apply') {
        equipmentSettings.clear();
        clearMapperSession();
      }
    }
    if (payload.mode === 'preview' && payload.expectedSaveFingerprint) assertPreparedSave(payload, saveFingerprint(payload.savePath));
    const result = payload.confirmedDirect
      ? {...generated, planId:undefined, dynastyId, details:{warnings:generated.details?.warnings ?? [], protectedRtgPlayers:generated.details?.protectedRtgPlayers ?? 0}}
      : pagePlanResult({...generated,dynastyId});
    if (payload.mode === 'preview' && result.planId) setPlanAudit(result.planId, audit);
    if (result.status !== 'failed') toolProgress(94, payload.confirmedDirect ? 'Finishing the run…' : 'Saving review details…');
    let reviewAvailable = false, reviewError = null;
    // save is synchronous and read-only, and this worker serializes requests.
    // Avoid cloning the entire dynasty just to immediately serialize it again.
    try { if (!payload.confirmedDirect) reviewAvailable = reviews.save(audit.runId, result, result.planId ? snapshotPlanRows(result.planId,{clone:false}) : null); }
    catch (error) { reviewError = error.message; }
    let appliedSaveFingerprint = null;
    if (payload.mode === 'apply' && result.status === 'completed') {
      try { appliedSaveFingerprint = saveFingerprint(payload.savePath); } catch { /* Report the completed write even if the file was then removed. */ }
    }
    return {result, reviewAvailable, reviewError, appliedSaveFingerprint};
  }
  if (action === 'search') return searchPlanRows(payload.planId, payload.query, 100, payload.filters,payload.page,payload.sort,payload.groupByPlayer);
  if (action === 'mapperTargets') return queryMapperTargets(payload);
  if (action === 'donors') return prepareEquipmentDonors(context);
  if (action === 'clearMemory') {
    preparation.clear();
    equipmentSettings.clear();
    const {franchise} = await openCfb27Save(payload.savePath, payload.schemaPath);
    return memory.clear(await equipmentDynastyId(franchise));
  }
  if (action === 'clearAnimationMemory') {
    assertPreparedSave(payload, saveFingerprint(payload.savePath));
    const {franchise} = await openCfb27Save(payload.savePath, payload.schemaPath);
    const dynastyId = await equipmentDynastyId(franchise);
    assertPreparedSave(payload, saveFingerprint(payload.savePath));
    return animationMemory.clear(dynastyId);
  }
  if (action === 'home') return readToolHomeContext(payload.savePath, payload.schemaPath);
  if (action === 'lines') return readSeasonLines(context);
  if (action === 'review') return reviews.get(payload.id);
  if (action === 'pruneReviews') return reviews.prune(payload.ids);
  throw new Error('Unknown background tool operation.');
}

let queue = Promise.resolve();
parentPort.on('message', ({id, action, payload}) => {
  parentPort.postMessage({id, type:'progress', progress:{percent:0, message:'Waiting for the current operation…'}});
  queue = queue.then(async () => {
    try {
      const value = await withToolProgress(progress => parentPort.postMessage({id, type:'progress', progress}), async () => {
        toolProgress(1, 'Starting…');
        const value = await execute(action, payload);
        toolProgress(99, 'Finishing…');
        return value;
      });
      parentPort.postMessage({id, value});
    } catch (error) {
      parentPort.postMessage({id, error:{message:error.message, code:error.code, stack:error.stack}});
    }
  });
});
