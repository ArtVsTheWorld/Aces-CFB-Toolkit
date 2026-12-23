import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {mapperCatalog} from '../src/main/tools/equipmentMapper/catalog.js';
import {buildMapperPreview} from '../src/main/tools/equipmentMapper/core.js';
import MapperEditor from '../src/shared/mapperEditor.cjs';
const catalog=mapperCatalog({confirmed:true,unlocked:true,ace:true}),e=(slotType,itemAssetName)=>({slotType,itemAssetName});
const find=(slot,asset)=>{const i=catalog.items.find(i=>i.slot===slot&&i.asset===asset);assert.ok(i,asset);return i.id;};
const copy=(slot,asset)=>({action:'copy',replacementId:find(slot,asset),scope:'all'});
const player=elements=>({row:7,visualRow:7,player:'Test Player',team:'Test',position:'WR',branding:'nike',rawData:JSON.stringify({loadouts:[{loadoutType:'PlayerOnField',loadoutElements:elements}]})});
const cutoff=[e('OuterShirt','Gear_JerseyStyle_RolledLowest_Untucked'),e('OuterPants','GearPants_Cutoff'),e('InnerShirt','G_CompressionT_Crew_ShortSleeve_Basic_WHI')];
test('removing an undershirt while wearing cutoff pants creates no conflict',()=>{
 const p=player(cutoff),original=structuredClone(p),result=buildMapperPreview([p],catalog,[{action:'replace',sourceId:find('InnerShirt','G_CompressionT_Crew_ShortSleeve_Basic_WHI'),replacementId:find('InnerShirt','Undershirt_None'),matchMode:'item',scope:'all'}]);
 assert.equal(result.changes.length,1);assert.equal(result.blocked.length,0);assert.equal(result.compatibilityWarnings.length,0);
 const edited=JSON.parse(result.changes[0].newRawData).loadouts[0].loadoutElements;
 assert.equal(edited.find(item=>item.slotType==='OuterPants').itemAssetName,'GearPants_Cutoff');assert.deepEqual(p,original);
 const safe=buildMapperPreview([p],catalog,[copy('InnerShirt','Gear_Undershirt_Ace_Compression_White')]);assert.equal(safe.changes.length,1);assert.equal(safe.compatibilityWarnings.length,0);
 const unlocked=mapperCatalog({confirmed:true,unlocked:true});
 for(const [rule,reason] of [[{action:'replace',sourceId:find('InnerShirt','G_CompressionT_Crew_ShortSleeve_Basic_WHI'),replacementId:find('InnerShirt','Undershirt_None'),matchMode:'item',scope:'all'},/require an undershirt/],[copy('OuterShirt','Gear_JerseyStyle_RolledLowest'),/require a compatible untucked jersey/]]){
  const old=buildMapperPreview([p],unlocked,[rule]);
  assert.match(old.compatibilityWarnings[0].reason,reason);
 }
});
test('active item and correction checks explain jersey, arm and mask conflicts',()=>{
 const cases=[
  [[e('LeftArmWear','GearArmSleeve_Quarter_sleeveLongUnderarmor_normal_White')],copy('InnerShirt','G_CompressionT_Crew_LongSleeve_NikeHQ_B_GLD'),/Longsleeve undershirts.*arm sleeves/],
  [[e('MouthWear','GearMouthpiece_PacifierDual_White')],copy(catalog.items.find(i=>i.asset==='GearNeckpad_VintageNeckRoll').slot,'GearNeckpad_VintageNeckRoll'),/Masks and balaclavas require a hanging mouthpiece/]
 ];
 for(const [elements,rule,expected] of cases){const result=buildMapperPreview([player(elements)],catalog,[rule]);assert.equal(result.changes.length,1);assert.equal(result.blocked.length,0);assert.match(result.compatibilityWarnings[0].reason,expected);}
 const tee=copy('InnerShirt','G_CompressionT_Crew_ShortSleeve_99Club_B_GOL'),jersey=player([e('OuterShirt','Gear_JerseyStyle_RolledLowest_Untucked')]);
 const unlocked=mapperCatalog({confirmed:true,unlocked:true});
 assert.match(buildMapperPreview([jersey],unlocked,[tee]).compatibilityWarnings[0].reason,/Relaxed tees.*jersey/);
 assert.equal(buildMapperPreview([jersey],catalog,[tee]).compatibilityWarnings.length,0);
});
test('cutoff pants and leg layers can be assigned in either order without Mapper warnings',()=>{
 const regular=cutoff.map(item=>item.slotType==='OuterPants'?e('OuterPants','GearPants_AboveKnee'):item);
 for(const base of ['GearLegsBase_LeftSleeve_White','GearLegsBase_RightSleeve_Black','GearLegBase_Socks_Under_Both_Black']){
  const addLayer=buildMapperPreview([player(cutoff)],catalog,[copy('InnerPants',base)]);
  const addPants=buildMapperPreview([player([...regular,e('InnerPants',base)])],catalog,[copy('OuterPants','GearPants_Cutoff')]);
  for(const result of [addLayer,addPants]){
   assert.equal(result.blocked.length,0);
   assert.equal(result.compatibilityWarnings.length,0);
   const gear=JSON.parse(result.changes[0].newRawData).loadouts[0].loadoutElements;
   assert.equal(gear.find(item=>item.slotType==='InnerPants').itemAssetName,base);
   assert.equal(gear.find(item=>item.slotType==='OuterPants').itemAssetName,'GearPants_Cutoff');
  }
 }
});
test('existing incompatibilities do not become new warnings for unrelated edits',()=>{
 const p=player([e('OuterShirt','Gear_JerseyStyle_RolledLowest_Untucked'),e('InnerShirt','G_CompressionT_Crew_ShortSleeve_99Club_B_GOL')]),paint=catalog.items.find(i=>i.slot==='FacePaint'&&!/None$/.test(i.asset));assert.ok(paint);
 assert.equal(buildMapperPreview([p],catalog,[copy(paint.slot,paint.asset)]).compatibilityWarnings.length,0);
});
const renderer=()=>{const c=vm.createContext({escapeHtml:s=>String(s).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]))});vm.runInContext(fs.readFileSync('src/renderer/results-ui.js','utf8'),c);return c;};
test('327 identical warnings collapse to one short reason and count while other tools keep their player details',()=>{
 const c=renderer(),warnings=Array.from({length:327},(_,row)=>({row,player:'Player '+row,team:'Team',reason:'Relaxed tees cannot be worn with this jersey style'})),result={resultKind:'equipment-mapper',details:{compatibilityWarnings:warnings,warnings:['Mappings match the original equipment. Other equipment stays unchanged.']}};
 const summary=c.mapperCompatibilitySummary(result);assert.equal(summary.length,1);assert.equal(summary[0],'Relaxed tees cannot be worn with this jersey style. (327 players)');assert.equal(c.runIssues(result).compatibility.length,1);assert.equal(c.runIssues(result).notes.length,1);assert.equal(c.runIssues(result).warnings.length,0);assert.doesNotMatch(c.runIssueMarkup(result),/Player 0|326 more notices/);
 assert.match(c.runIssues({...result,resultKind:'equipment-patcher'}).compatibility[0],/Team.*Player 0/);
 warnings.push({...warnings[0]});assert.equal(c.mapperCompatibilitySummary(result)[0],summary[0]);
 warnings.push({row:5,reason:'<unsafe text>'});assert.match(c.runIssueMarkup(result),/&lt;unsafe text&gt;/);
});
test('Apply confirmation includes brief reasons and keeps its explicit Apply Anyway action',async()=>{
 const c=renderer();let message;c.confirmSaveWrite=(title,text,button)=>{message=text;assert.equal(button,'Apply Anyway');return Promise.resolve(false);};c.document={querySelector:()=>null};vm.runInContext(fs.readFileSync('src/renderer/equipment-mapper.js','utf8'),c);
 const warnings=Array.from({length:5},(_,row)=>({row,reason:'Conflict '+row}));assert.equal(await c.confirmMapperCompatibility({details:{compatibilityWarnings:warnings}}),false);assert.match(message,/Conflict 0.*Conflict 1.*Conflict 2/);assert.doesNotMatch(message,/Conflict 3|Conflict 4/);assert.match(message,/Plus 2 other conflicts listed in the preview/);
});

test('rule sentences explain color matching, wearing conditions, removal and assignment',()=>{
 const items=catalog.items,sourceId=find('InnerShirt','G_CompressionT_Crew_ShortSleeve_Basic_WHI'),replacementId=find('InnerShirt','Undershirt_None'),wearingItemId=find('OuterShirt','Gear_JerseyStyle_RolledLowest_Untucked');
 const rule={action:'replace',sourceId,replacementId,wearingItemId,matchMode:'item'};
 assert.match(MapperEditor.describe(rule,items).sentence,/Remove White Compression Tee \(any color\), only from players wearing Lowest Rolled Jersey Untucked\./);
 const assigned=MapperEditor.describe({...rule,action:'copy',replacementId:sourceId,preserveColor:true},items).sentence;assert.match(assigned,/Assign White Compression Tee/);assert.match(assigned,/only to players wearing/);assert.match(assigned,/keeping each player's current color/);
});

test('impact counts unique players across outfits/rules and explains frequency, no-ops and blocked players',()=>{
 const input=Array.from({length:10},(_,row)=>({...player(cutoff),row,visualRow:row,player:'Test '+row})),same=copy('InnerShirt','G_CompressionT_Crew_ShortSleeve_Basic_WHI'),change=copy('InnerShirt','Gear_Undershirt_Ace_Compression_White');
 const half=buildMapperPreview(input,catalog,[{...change,frequency:50,fillToFrequency:true}]);assert.equal(half.impact.matching,10);assert.equal(half.impact.changing,5);assert.equal(half.impact.unchanged,5);assert.equal(half.impact.unchangedReasons[0].reason,'Not selected by the frequency setting');
 const noop=buildMapperPreview(input,catalog,[same]);assert.equal(noop.impact.unchanged,10);assert.equal(noop.impact.unchangedReasons[0].reason,'Already has the requested equipment');
 const twice=input.map(p=>({...p,rawData:JSON.stringify({loadouts:[...JSON.parse(p.rawData).loadouts,...JSON.parse(p.rawData).loadouts]})}));
 const double=buildMapperPreview(twice,catalog,[change,change]);assert.equal(double.impact.matching,10);assert.equal(double.impact.changing,10);assert.equal(double.impact.unchanged,0);
 const blocked=buildMapperPreview(input.map(p=>({...p,shared:true})),catalog,[change]);assert.equal(blocked.impact.changing,0);assert.equal(blocked.impact.unchanged,10);assert.match(blocked.impact.unchangedReasons[0].reason,/Blocked/);
 const unrelated={action:'replace',sourceId:find('InnerShirt','Undershirt_None'),replacementId:same.replacementId,scope:'all'};
 const excluded=buildMapperPreview(input,catalog,[{...change,frequency:0},unrelated]);assert.equal(excluded.impact.unchanged,10);assert.equal(excluded.impact.unchangedReasons[0].reason,'Not selected by the frequency setting');
});

test('conflict badge uses the roster red asterisk and impact metrics remain stable when rows are paged',()=>{
 const c=renderer();vm.runInContext(fs.readFileSync('src/renderer/equipment-mapper.js','utf8'),c);
 const badge=c.mapperConflictBadge({compatibilityReason:'Relaxed tees cannot be worn with this jersey style'});assert.match(badge,/class="roster-position-change mapper-conflict-badge"/);assert.match(badge,/>\*<\/span>/);assert.match(badge,/tabindex="0"/);assert.match(badge,/title="Relaxed tees cannot be worn with this jersey style"/);assert.equal(c.mapperConflictBadge({}),'');
 const result={resultKind:'equipment-mapper',mode:'preview',details:{impact:{matching:327,changing:200,unchanged:127,unchangedReasons:[{reason:'Not selected by the frequency setting',players:127}]},ruleSummaries:['Remove Compression Tee.'],changes:[]}};
 assert.equal(c.runPrimaryMetrics(result).map(i=>i.value).join(','),'327,200,127');assert.match(c.mapperPreviewExplanation(result),/127 players/);assert.match(c.mapperPreviewExplanation(result),/Remove Compression Tee/);
});
