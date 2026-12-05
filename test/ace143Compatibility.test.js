import test from 'node:test';
import assert from 'node:assert/strict';
import {equipmentItem, equipmentColorVariant} from '../src/main/tools/equipment/catalog.js';
import {ACE_LEGACY_JERSEY_FALLBACK, ACE_ULTRA_TIGHT_SLEEVES} from '../src/main/tools/equipment/aceInventory.js';
import {enforceEquipmentCompatibility, RELAXED_TEE_REPLACEMENTS} from '../src/main/tools/equipment/core/compatibility.js';
import {canGenerateEquipment} from '../src/main/tools/equipment/core/generatedCompatibility.js';
import {applyGlobalEquipmentFixes} from '../src/main/tools/equipment/core/globalFixes.js';
import {applyModdedRandomizerEquipment, mulberry32} from '../src/main/tools/equipment/core/patcher.js';
import {modPoolDefinitions, normalizeModPools} from '../src/main/tools/equipment/core/modPools.js';
import {
  ABOVE_KNEE_PANTS, ACE_MID_LENGTH_CUTOFF, CUTOFF_PANTS, CUTOFF_KNEE_BRACE_CONFLICT,
  KNEE_BRACE_SLOTS, NO_KNEE_BRACE
} from '../src/main/tools/equipment/core/uniformCompatibility.js';
import {quickstartSettings, finishQuickstartEquipment} from '../src/main/tools/equipmentQuickstart/runner.js';
import {mapperCatalog} from '../src/main/tools/equipmentMapper/catalog.js';
import {buildMapperPreview} from '../src/main/tools/equipmentMapper/core.js';
import {createMapperReviewSource, applyMapperReviewChoices} from '../src/main/tools/equipmentMapper/conflictReview.js';

const elem = (slotType, itemAssetName) => ({slotType, itemAssetName});
const field = loadoutElements => ({loadoutType:'PlayerOnField',loadoutElements});
const at = (elements, slot) => elements.find(element => element.slotType === slot)?.itemAssetName;
const tees = Object.keys(RELAXED_TEE_REPLACEMENTS);
const standardJersey = 'Gear_JerseyStyle_SleeveStandard';
const cutoffJersey = 'Gear_JerseyStyle_RolledLowest_Untucked';
const braces = KNEE_BRACE_SLOTS.map(slot => elem(slot, 'GearKneeBrace_Standard'));
const neckwear = [
  elem('NeckWear','NeckWear_Turtleneck_Scrunched'),
  elem('FaceWear','FaceGear_BalaclavaOverNose'),
  elem('FaceWear','FaceGear_BalaclavaUnderLip'),
  elem('Neckpad','GearNeckpad_VintageNeckRoll'),
  elem('Neckpad','GearNeckpad_SkiBlack')
];
const raw = elements => JSON.stringify({loadouts:[field(elements)]});
const outfit = serialized => JSON.parse(serialized).loadouts[0].loadoutElements;
const record = {isEmpty:false,FirstName:'Test',LastName:'Player',TeamIndex:1,Position:'WR',
  SchoolYear:'Freshman',CharacterVisuals:(10).toString(2).padStart(15,'0')+'0'.repeat(17)};
const mapperPlayers = elements => [{row:0, visualRow:0, player:'Test Player', team:'Test', position:'WR', rawData:raw(elements)}];
const assign = (slot, asset) => ({action:'copy',replacementId:'catalog:'+slot+':'+asset,scope:'all'});
const context = ace => ({usingUnlockedMod:true,usingAceEquipmentMod:ace});

test('Ace permits all verified Relaxed Tee styles across generation and cleanup', () => {
  const jerseys = [standardJersey, cutoffJersey, ACE_LEGACY_JERSEY_FALLBACK];
  for (const ace of [false,true]) {
    for (const tee of tees) {
      for (const jersey of jerseys) {
        const shirt = elem('InnerShirt',tee), outer = elem('OuterShirt',jersey);
        const expected = ace || jersey === standardJersey;
        assert.equal(canGenerateEquipment([field([shirt])],equipmentItem(jersey),['OuterShirt'],'WR',context(ace)),expected);
        const elements = [outer,shirt];
        enforceEquipmentCompatibility(elements,context(ace));
        assert.equal(at(elements,'InnerShirt'),expected ? tee : 'Undershirt_None');
      }
      for (const other of neckwear) {
        const shirt = elem('InnerShirt',tee), elements = [shirt,structuredClone(other)];
        const item = equipmentItem(other.itemAssetName);
        if (item?.semantic.poolEligible) assert.equal(canGenerateEquipment([field([shirt])],item,[other.slotType],'WR',context(ace)),ace,other.itemAssetName);
        enforceEquipmentCompatibility(elements,context(ace));
        assert.equal(at(elements,other.slotType) === other.itemAssetName,ace,other.itemAssetName);
      }
    }
  }
});

test('Patcher and Quickstart keep Ace tee combinations and clear cutoff knee braces in both mod modes', () => {
  for (const ace of [false,true]) {
    for (const tool of ['patcher','quickstart']) {
      const jersey = 'Gear_JerseyStyle_RolledLowest';
      const [tee] = tees;
      const elements = [elem('OuterPants',ABOVE_KNEE_PANTS),elem('OuterShirt',jersey),
        elem('InnerShirt',tee),structuredClone(neckwear[1]),...structuredClone(braces),elem('InnerPants','GearLegsBase_LeftSleeve_White')];
      const visuals = [{isEmpty:false, RawData:raw(elements)}];
      const patcher = {...context(ace),protectOriginalEaPlayers:false,sleeveCompatibilityFix:true,cutoffPantsFix:true,
        cutoffPantsCaps:{WR:100},fillFrequencies:{cutoffPants:true},adjustOutfitForCutoff:true,seed:1};
      const args = {players:[record],visuals,visualsTableId:10,seed:1,rosterRows:new Set([0]),
        processedRows:new Set([0]),teamNames:new Map([[1,'Test']]),changes:[]};
      const fixes = tool==='patcher' ? applyGlobalEquipmentFixes(args.players, visuals, 10, patcher)
        : finishQuickstartEquipment({...args,settings:{...quickstartSettings({unlocked:true,ace,protectOriginalEaPlayers:false}),patcher}}).fixes;
      const result = outfit(visuals[0].RawData);
      assert.equal(at(result,'OuterPants'),ace ? ACE_MID_LENGTH_CUTOFF : CUTOFF_PANTS);
      assert.equal(at(result,'InnerShirt'),ace ? tee : RELAXED_TEE_REPLACEMENTS[tee]);
      assert.equal(at(result,'OuterShirt'),ace ? jersey : 'Gear_JerseyStyle_RolledLow');
      assert.equal(at(result,'InnerPants'),'GearLegsBase_LeftSleeve_White');
      for (const slot of KNEE_BRACE_SLOTS) assert.equal(at(result,slot),NO_KNEE_BRACE);
      assert.equal(fixes.cutoffPantsChanges.filter(change => KNEE_BRACE_SLOTS.includes(change.slot)).length,2);
    }
  }
});

test('Randomizer rejects new braces on cutoffs and Ace pant rolls keep pants over existing braces', () => {
  for (const ace of [false,true]) {
    for (const pants of [ABOVE_KNEE_PANTS,CUTOFF_PANTS,ACE_MID_LENGTH_CUTOFF]) {
      const elements = [elem('OuterPants',pants),elem('OuterShirt',cutoffJersey),elem('InnerShirt',tees[0]),...structuredClone(braces)];
      for (const slot of KNEE_BRACE_SLOTS) assert.equal(canGenerateEquipment([field(elements)],
        equipmentItem('GearKneeBrace_Standard'),[slot],'WR',context(ace)),pants===ABOVE_KNEE_PANTS);
    }
    const loadouts = [field([elem('OuterPants',ABOVE_KNEE_PANTS),elem('InnerShirt',tees[0]),...structuredClone(braces)])];
    const pools = Object.fromEntries(Object.entries(modPoolDefinitions()).map(([origin,categories]) =>
      [origin,Object.fromEntries(categories.map(category => [category.id,{chance:0,items:[]}]))]));
    pools.ace.pants = {chance:100,items:[ACE_MID_LENGTH_CUTOFF]};
    pools.ace.jerseys = {chance:100,items:[ACE_ULTRA_TIGHT_SLEEVES]};
    const modPools = normalizeModPools(pools, 10, context(ace));
    applyModdedRandomizerEquipment(loadouts,{position:'WR',branding:'nike'},mulberry32(7),0,undefined,{...context(ace),modPools});
    const result = loadouts[0].loadoutElements;
    assert.equal(at(result,'OuterPants'),ace ? ACE_MID_LENGTH_CUTOFF : ABOVE_KNEE_PANTS);
    assert.equal(at(result,'OuterShirt'),ace ? ACE_LEGACY_JERSEY_FALLBACK : undefined);
    assert.equal(at(result,'InnerShirt'),tees[0]);
    for (const slot of KNEE_BRACE_SLOTS) assert.equal(at(result,slot),ace ? NO_KNEE_BRACE : 'GearKneeBrace_Standard');
  }
});

test('Mapper warns about tee combinations and preserves explicitly requested braces', () => {
  for (const ace of [false,true]) {
    const catalog = mapperCatalog({confirmed:true,unlocked:true,ace});
    const head = [elem('HeadWear','GearHelmet_Axiom'),elem('FaceMask','FaceMask_Axiom_Axiom2')];
    for (const other of [elem('OuterShirt',ace ? ACE_ULTRA_TIGHT_SLEEVES : cutoffJersey),neckwear[1]]) {
      const preview = buildMapperPreview(mapperPlayers([...head,structuredClone(other)]),catalog,[assign('InnerShirt',tees[0])]);
      assert.equal(preview.changes.length,1);
      assert.equal(preview.compatibilityWarnings.some(warning => /Relaxed tees/.test(warning.reason)),!ace);
    }
    for (const pants of ace ? [CUTOFF_PANTS,ACE_MID_LENGTH_CUTOFF] : [CUTOFF_PANTS]) {
      const gear = [...head,elem('InnerShirt','Gear_Undershirt_CompressionTCrewSleeveless_White'),elem('OuterShirt',cutoffJersey)];
      for (const [original,rule] of [
        [[...gear,elem('OuterPants',ABOVE_KNEE_PANTS),...braces],assign('OuterPants',pants)],
        [[...gear,elem('OuterPants',pants),braces[1]],assign('LeftKneeBrace','GearKneeBrace_Standard')]
      ]) {
        const preview = buildMapperPreview(mapperPlayers(original),catalog,[rule]);
        assert.equal(preview.compatibilityWarnings[0]?.reason,CUTOFF_KNEE_BRACE_CONFLICT);
        const source = createMapperReviewSource(preview,catalog);
        const group=source.groups[0];
        if(rule.replacementId.includes('KneeBrace')){
          assert.equal(group.variants[0].available,false);
          assert.match(group.variants[0].reason,/knee brace assigned/);
          assert.deepEqual(applyMapperReviewChoices(source,{groups:{[group.id]:'skip'}}).preview.changes,[]);
          continue;
        }
        const reviewed = applyMapperReviewChoices(source,{groups:{[group.id]:'fix'}}).preview;
        assert.equal(reviewed.compatibilityWarnings.length,0);
        const result = outfit(reviewed.changes[0].newRawData);
        assert.equal(at(result,'OuterPants'),pants);
        for (const slot of KNEE_BRACE_SLOTS) assert.equal(at(result,slot),NO_KNEE_BRACE);
      }
    }
  }
});

test('stock sleeveless undershirts and Ace Base Layers keep separate selectable families', () => {
  const stock = mapperCatalog({confirmed:true,unlocked:true});
  const ace = mapperCatalog({confirmed:true,unlocked:true,ace:true});
  const old = 'Gear_Undershirt_CompressionTCrewSleeveless_White';
  const current = 'Gear_Undershirt_Ace_Compression_White';
  const id = 'catalog:InnerShirt:'+old;
  assert.equal(stock.items.find(item => item.id===id).legacy,undefined);
  assert.equal(ace.items.find(item => item.id===id).legacy,undefined);
  assert.equal(equipmentColorVariant(old,'white',context(true)),old);
  assert.equal(equipmentColorVariant(current,'primary',context(true)),'Gear_Undershirt_Ace_Compression_Primary');
  const preview = buildMapperPreview(mapperPlayers([]),ace,[assign('InnerShirt',old)]);
  assert.equal(at(outfit(preview.changes[0].newRawData),'InnerShirt'),old);
});

test('stock sleeveless colors fit only Rolled Jersey and Rolled Jersey Low, while all four Ace Base Layers fit every jersey', () => {
  const rolled=['Gear_JerseyStyle_Rolled','Gear_JerseyStyle_RolledLow'];
  const lowest=[ACE_ULTRA_TIGHT_SLEEVES,'Gear_JerseyStyle_RolledLowest',cutoffJersey];
  for(const [stockSuffix,baseSuffix] of [['_White','White'],['_Black','Black'],['','Primary'],['_Secondary','Secondary']]){
    const stock='Gear_Undershirt_CompressionTCrewSleeveless'+stockSuffix,base='Gear_Undershirt_Ace_Compression_'+baseSuffix;
    for(const jersey of [...rolled,...lowest,standardJersey]){
      const source=[elem('OuterShirt',jersey)];
      const fits=rolled.includes(jersey);
      for(const ace of [false,true]){
        assert.equal(canGenerateEquipment([field(source)],equipmentItem(stock),['InnerShirt'],'WR',context(ace)),fits);
        const existing=[...structuredClone(source),elem('InnerShirt',stock)];
        enforceEquipmentCompatibility(existing,context(ace));
        assert.equal(at(existing,'OuterShirt'),jersey);
        assert.equal(at(existing,'InnerShirt'),fits?stock:ace?base:'Undershirt_None');
      }
      assert.equal(canGenerateEquipment([field(source)],equipmentItem(base),['InnerShirt'],'WR',context(true)),true);
    }
  }
});

test('Mapper Review Fix preserves the selected stock shirt or jersey and honors the stock color', () => {
  const stock='Gear_Undershirt_CompressionTCrewSleeveless_White',base='Gear_Undershirt_Ace_Compression_White';
  const head=[elem('HeadWear','GearHelmet_Axiom'),elem('FaceMask','FaceMask_Axiom_Axiom2')];
  for(const ace of [false,true]){
    const lib=mapperCatalog({confirmed:true,unlocked:true,ace});
    const fit=buildMapperPreview(mapperPlayers([...head,elem('OuterShirt','Gear_JerseyStyle_Rolled')]),lib,[assign('InnerShirt',stock)]);
    assert.equal(fit.compatibilityWarnings.length,0);
    for(const [elements,rule,expectedShirt,expectedJersey] of [
      [[...head,elem('OuterShirt',cutoffJersey)],assign('InnerShirt',stock),stock,'Gear_JerseyStyle_RolledLow'],
      [[...head,elem('OuterShirt','Gear_JerseyStyle_RolledLow'),elem('InnerShirt',stock)],assign('OuterShirt',cutoffJersey),ace?base:'Undershirt_None',cutoffJersey]
    ]){
      const preview=buildMapperPreview(mapperPlayers(elements),lib,[rule]);
      assert.match(preview.compatibilityWarnings[0]?.reason,/only fit Rolled Jersey and Rolled Jersey Low/);
      const review=createMapperReviewSource(preview,lib);
      const reviewed=applyMapperReviewChoices(review,{groups:Object.fromEntries(review.groups.map(group=>[group.id,'fix']))}).preview;
      assert.equal(reviewed.compatibilityWarnings.length,0);
      const result=outfit(reviewed.changes[0].newRawData);
      assert.equal(at(result,'InnerShirt'),expectedShirt);
      assert.equal(at(result,'OuterShirt'),expectedJersey);
    }
  }
});
