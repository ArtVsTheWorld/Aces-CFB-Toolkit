import { loadObservedCatalog } from '../src/main/tools/rosterGenerator/catalog.js';
import { NAME_TONE_LABELS, rosterNameEligible, rosterNameToneCatalog } from '../src/main/tools/rosterGenerator/nameToneCatalog.js';

const {catalog} = loadObservedCatalog();
const csv = row => row.map(value => '"' + String(value ?? '').replaceAll('"','""') + '"').join(',');
const header = ['Name','Kind','Standard selectable','Standard tone','Light eligible','No Light rule',
  'Spelling group Light','Spelling group non-Light','Spelling group non-Light cohorts','Needs review','Evidence',
  'Observed light','Observed medium','Observed dark','2026 FBS count','Latino mix tone','Polynesian mix tone'];
console.log(csv(header));
for (const [kind, entries] of Object.entries(rosterNameToneCatalog(catalog))) {
  for (const entry of [...entries.values()].sort((a,b)=>a.name.localeCompare(b.name))) {
    console.log(csv([entry.name, kind === 'first' ? 'First name' : 'Surname',entry.standard ? 'Yes' : 'No',
      NAME_TONE_LABELS[entry.tag],entry.standard ? (rosterNameEligible(catalog,kind,entry.name,'standard',1) ? 'Yes' : 'No') : '',
      entry.lightEligibility?.reason,entry.lightEligibility?.light,entry.lightEligibility?.nonLight,entry.lightEligibility?.cohorts,
      entry.review ? 'Yes' : 'No',entry.evidence,
      entry.counts.light,entry.counts.medium,entry.counts.dark,entry.fbsCount,
      NAME_TONE_LABELS[entry.mixes.latino],NAME_TONE_LABELS[entry.mixes.polynesian]]));
  }
}
