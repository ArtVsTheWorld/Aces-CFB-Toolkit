import test from 'node:test';
import assert from 'node:assert/strict';
import {applyModdedRandomizerEquipment,patchFreshmanEquipment} from '../src/main/tools/equipment/core/patcher.js';
import {applyGlobalEquipmentFixes,rollFacemask} from '../src/main/tools/equipment/core/globalFixes.js';
import {normalizeModPools} from '../src/main/tools/equipment/core/modPools.js';
import {facemaskFitsHelmet,facemaskPoolForPosition,facemaskPositionAllowed,isCageFacemask,isBarlessAxiomMask,OAKLEY_CLEAR_VISOR,helmetModelsFor,normalizeFacemaskPools,normalizeHelmetDistribution,rollCompatibleFacemask} from '../src/main/tools/equipment/core/helmets.js';
import {mapperCatalog} from '../src/main/tools/equipmentMapper/catalog.js';
import {quickstartSettings} from '../src/main/tools/equipmentQuickstart/runner.js';
import {SPECTER_ITEMS} from '../src/main/tools/equipment/specterInventory.js';

const stock='GearHelmet_Axiom', helmet='GearHelmet_AxiomShoc', mask='GearFaceMask_AxiomRobotStraight', visor='GearVisor_visormirror';
const e=(slotType,itemAssetName)=>({slotType,itemAssetName});
const outfit=(head=stock,face=mask,shield)=>[{loadoutType:'PlayerOnField',loadoutElements:[e('HeadWear',head),e('FaceMask',face),...(shield?[e('Visor',shield)]:[])]}];
const record=(row,Position='WR')=>({FirstName:'Test',LastName:String(row),Position,TeamIndex:1,SchoolYear:row?'Senior':'Freshman',OverallRating:80,CharacterVisuals:(0x140000+row).toString(2).padStart(32,'0')});
const visual=loadouts=>({RawData:JSON.stringify({loadouts})});
const asset=(loadouts,slot)=>loadouts[0].loadoutElements.find(item=>item.slotType===slot)?.itemAssetName;

test('Specter is opt-in, shares the stock mask family, and withholds pending choices',()=>{
  const off=mapperCatalog({confirmed:true}), on=mapperCatalog({confirmed:true,specter:true});
  for(const item of SPECTER_ITEMS){
    assert.ok(!off.items.some(row=>row.asset===item.itemName));
    assert.equal(on.items.some(row=>row.asset===item.itemName&&row.origin==='specter'),!item.specterPending);
  }
  assert.equal(helmetModelsFor(true).filter(model=>model.requiresSpecter).length,4);
  assert.deepEqual(normalizeHelmetDistribution({mode:'custom',global:{[helmet]:100}}).global[stock],100);
  assert.equal(normalizeHelmetDistribution({mode:'custom',global:{[helmet]:100}},true).global[helmet],100);
  assert.ok(facemaskFitsHelmet(mask,helmet));
  assert.ok(!facemaskFitsHelmet(mask,'GearHelmet_SchuttF7Protilt'));
});

test('Specter’s pools add only compatible options and start off in both equipment tools',()=>{
  const options=quickstartSettings({specter:true});
  assert.equal(options.randomizer.modPools.specter.helmets.chance,0);
  assert.equal(options.randomizer.modPools.specter.visors.chance,0);
  assert.throws(()=>quickstartSettings({specterPool:true}),/Select Specter/);
  const modPools=normalizeModPools({specter:{helmets:{chance:100,items:[helmet]},visors:{chance:100,items:[visor]}}});
  for(const position of ['WR','LT']){
    const loadouts=outfit(), added=applyModdedRandomizerEquipment(loadouts,{position},()=>0,1,null,{usingSpecterMod:true,modPools});
    assert.equal(asset(loadouts,'HeadWear'),helmet);
    assert.equal(asset(loadouts,'FaceMask'),mask);
    assert.equal(asset(loadouts,'Visor'),position==='WR'?visor:undefined);
    assert.equal(added.specter.length,position==='WR'?2:1);
  }
});

test('external donor copying respects the Specter toggle and keeps helmet and mask together',()=>{
  const target=record(0), donor={...record(0),SchoolYear:'Senior'};
  for(const enabled of [false,true]){
    const visuals=[visual(outfit())], donorVisualRecords=[visual(outfit(helmet,mask,visor))];
    const result=patchFreshmanEquipment([target],visuals,10,{donorPlayerRecords:[donor],donorVisualRecords,donorRows:[0],usingSpecterMod:enabled,protectOriginalEaPlayers:false,apply:true});
    assert.equal(result.changes.length,1);
    const loadouts=JSON.parse(visuals[0].RawData).loadouts;
    assert.equal(asset(loadouts,'HeadWear'),enabled?helmet:stock);
    assert.equal(asset(loadouts,'Visor'),enabled?visor:undefined);
    assert.equal(asset(loadouts,'FaceMask'),mask);
  }
});

test('Improve Helmets repairs an incompatible mask without replacing an offensive lineman’s helmet',()=>{
  const visuals=[visual(outfit(helmet,'GearFaceMask_F7RobotJagged'))];
  const result=applyGlobalEquipmentFixes([record(0,'LT')],visuals,10,{usingSpecterMod:true,helmetFix:true,protectOriginalEaPlayers:false});
  const loadouts=JSON.parse(visuals[0].RawData).loadouts;
  assert.equal(result.helmetPlayersChanged,1);
  assert.equal(asset(loadouts,'HeadWear'),helmet);
  assert.ok(facemaskFitsHelmet(asset(loadouts,'FaceMask'),helmet));
});

test('barless Axiom masks are rare and retain a clear Oakley visor in stock and Specter Axiom outfits',()=>{
  const barless=['GearFaceMask_Axiom2barsingle','GearFaceMask_Axiom3BarJagged','GearFaceMask_Axiom3BarLBJagged',
    'GearFaceMask_Axiom3BarLBSingle','GearFaceMask_Axiom3BarSingle','GearFaceMask_AxiomVenom'];
  for(const model of [stock,helmet]){
    assert.ok(barless.every(id=>isBarlessAxiomMask(id)&&facemaskFitsHelmet(id,model)));
    const preset=normalizeFacemaskPools({global:{[model]:barless}},true);
    assert.ok(preset.global[model].length);
    assert.ok(facemaskPoolForPosition(model,'LB',preset).every(isBarlessAxiomMask));
    for (const roll of [rng=>rollFacemask(model,'MLB',rng),rng=>rollCompatibleFacemask(model,'MLB',rng,preset)]) {
      const outcomes=Array.from({length:1000},(_,i)=>roll(()=>(i+.5)/1000));
      assert.equal(outcomes.filter(isBarlessAxiomMask).length,10);
    }
    const visuals=barless.map(id=>visual(outfit(model,id,'GearVisor_visorDark')));
    const result=applyGlobalEquipmentFixes(visuals.map((_,row)=>record(row,'LT')),visuals,10,{usingSpecterMod:true,helmetFix:true,protectOriginalEaPlayers:false});
    assert.equal(result.helmetAccessoryChanges.length,barless.length);
    for(const [index,row] of visuals.entries()){
      assert.equal(asset(JSON.parse(row.RawData).loadouts,'FaceMask'),barless[index]);
      assert.equal(asset(JSON.parse(row.RawData).loadouts,'Visor'),OAKLEY_CLEAR_VISOR);
    }
  }
  assert.ok(facemaskFitsHelmet('GearFaceMask_Axiom3BarLBJaggedDouble',stock));
});

test('cage masks require offensive linemen and share a 1% roll, even in an old cage-only preset',()=>{
  for(const suffix of ['Grid','Snowflake','Spyder','Web'])assert.ok(isCageFacemask('GearFaceMask_Axiom'+suffix));
  for(const [model,cage] of [[stock,'GearFaceMask_AxiomFullcage'],['GearHelmet_Speed_Flex','GearFaceMask_SpeedflexFullcage']]){
    assert.ok(facemaskFitsHelmet(cage,model)&&isCageFacemask(cage));
    assert.ok(!facemaskPositionAllowed(cage,['LT','WR']));
    const preset=normalizeFacemaskPools({global:{[model]:[cage]}});
    for(const position of ['WR','DT','K','C','RT']){
      let count=0;
      for(let trial=0;trial<1000;trial++) {
        if(isCageFacemask(rollCompatibleFacemask(model,position,()=>trial/1000,preset)))count++;
      }
      assert.equal(count,position==='C'||position==='RT'?10:0,model+' '+position);
    }
    const shared=rollCompatibleFacemask(model,['RT','WR'],()=>0);
    assert.ok(!isCageFacemask(shared)&&facemaskPoolForPosition(model,'WR').includes(shared));
  }
});
