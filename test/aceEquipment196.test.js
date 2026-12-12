import assert from 'node:assert/strict';
import test from 'node:test';
import EquipmentCollisions from '../src/shared/equipmentCollisions.cjs';
import MapperEditor from '../src/shared/mapperEditor.cjs';
import { validatePresetConfiguration } from '../src/main/services/toolPresets.js';
import { ACE_180_DISPLAY_NAMES, ACE_HOODIE_COLORS, ACE_ITEMS, ACE_LEGACY_JERSEY_FALLBACK, ACE_RETIRED_ITEMS, ACE_TATTOOS, ACE_ULTRA_TIGHT_SLEEVES, aceItem } from '../src/main/tools/equipment/aceInventory.js';
import { equipmentColorVariant, equipmentItem, EQUIPMENT_ITEMS } from '../src/main/tools/equipment/catalog.js';
import { applyModdedRandomizerEquipment, mulberry32, patchFreshmanEquipment } from '../src/main/tools/equipment/core/patcher.js';
import { modPoolEditorCatalog, normalizeModPools } from '../src/main/tools/equipment/core/modPools.js';
import { recolorPlayerAccessories } from '../src/main/tools/equipment/core/recolor.js';
import { removalCatalog } from '../src/main/tools/equipment/core/removal.js';
import { removeHandwarmers } from '../src/main/tools/equipment/core/targetedCorrections.js';
import { ACE_TATTOO_POOL, addRandomizerAceTattoos, applyUnlockedTattooPlan, clearPlayerTattoos, rollUnlockedTattoo } from '../src/main/tools/equipment/core/tattoos.js';
import { enforceEquipmentCompatibility } from '../src/main/tools/equipment/core/compatibility.js';
import { normalizeEquipmentOptions } from '../src/main/tools/equipment/runner.js';
import { buildMapperPreview } from '../src/main/tools/equipmentMapper/core.js';
import { mapperCatalog } from '../src/main/tools/equipmentMapper/catalog.js';
import { mapperItemPresentation } from '../src/main/tools/equipmentMapper/library.js';
import { quickstartOptions, quickstartSettings } from '../src/main/tools/equipmentQuickstart/runner.js';

const mods = {confirmed:true, unlocked:true, ace:true};
const enable = {usingUnlockedMod:true,usingAceEquipmentMod:true};
const element = (slotType,itemAssetName) => ({slotType,itemAssetName});
const field = (...loadoutElements) => ({loadoutType:'PlayerOnField',loadoutElements});
const sleeve = ACE_HOODIE_COLORS.white;
const necklace = 'GearNeckpad_OriginalIcedCuban';
const arm = ACE_TATTOOS[0].itemName;
const legacyPantsStrings = 'Waist_Ace_PantsStrings';
const leg = ACE_ITEMS.find(item => item.tattoo === 'leg').itemName;
const deepCopy = value => JSON.parse(JSON.stringify(value));

test('Ace is opt-in and requires Unlocked in all four tools and imported presets', () => {
  assert.throws(() => mapperCatalog({confirmed:true,ace:true}), /Unlocked 1\.0/);
  assert.throws(() => quickstartOptions({ace:true}), /Unlocked 1\.0/);
  assert.throws(() => normalizeEquipmentOptions({usingAceEquipmentMod:true},true), /Unlocked 1\.0/);
  assert.throws(() => normalizeEquipmentOptions({usingAceEquipmentMod:true},false), /Unlocked 1\.0/);
  for (const values of [
    {'mapper-mods':'{"confirmed":true,"ace":true}'}, {'quickstart-ace':true}, {'equipment-ace':true}, {'patcher-uses-ace':true}
  ]) assert.throws(() => validatePresetConfiguration({version:1,values}), /Unlocked 1\.0/);
  for (const values of [
    {'mapper-mods':JSON.stringify(mods)}, {'quickstart-ace':true,'quickstart-unlocked':true},
    {'equipment-ace':true,'equipment-unlocked':true}, {'patcher-uses-ace':true,'patcher-uses-unlocked':true},
    {'equipment-unlocked':true}, {'unlocked-tattoo-pool':['CujoMatty_ArmTats_35']}
  ]) assert.deepEqual(validatePresetConfiguration({version:1,values}),{version:1,values});
  const warnings=EquipmentCollisions.warnings({...mods,raw:true,eljax:true}).join('\n');
  assert.deepEqual(EquipmentCollisions.warnings(mods),[]);
  assert.match(EquipmentCollisions.aceHelp,/v1\.90.*Unlocked 1\.0\+.*Real CFB Player Tattoos.*mod manager/);
  for (const name of ['RAW Accessories','GameDay Gear','MMC']) assert.ok(warnings.includes(name));
  assert.ok(!warnings.includes(EquipmentCollisions.dependencyMessage));
  assert.ok(!quickstartOptions({unlocked:true}).ace);
});

test('the mod catalog exposes official names and verified slots only', () => {
  const library = mapperCatalog({...mods,raw:true,eljax:true});
  const stock = mapperCatalog({confirmed:true,unlocked:true});
  assert.equal(EquipmentCollisions.aceVersion,'1.90');
  assert.equal(ACE_ITEMS.length,98);
  assert.ok(library.items.every(item=>!ACE_RETIRED_ITEMS.includes(item.asset)));
  assert.ok(!stock.items.some(item => item.origin === 'ace'));
  for (const item of ACE_ITEMS) {
    const matches=library.items.filter(entry=>entry.asset===item.itemName);
    assert.equal(matches.length,item.tattoo&&!item.verifiedPlacement?0:item.slots.length,item.itemName);
    for (const match of matches) {
      assert.ok(item.slots.includes(match.slot));
      assert.deepEqual(mapperItemPresentation(library,match.slot,match.asset),{name:ACE_180_DISPLAY_NAMES[item.itemName.toLowerCase()]??item.displayName,source:'Ace’s Equipment Additions'});
    }
  }
  const removable = new Set(removalCatalog().map(item=>item.value));
  for (const asset of [sleeve,necklace,legacyPantsStrings,arm,leg]) assert.ok(removable.has(asset));
  for (const asset of [ACE_ULTRA_TIGHT_SLEEVES,...ACE_ITEMS.filter(item=>item.tattoo&&!item.verifiedPlacement).map(item=>item.itemName)]) assert.ok(!removable.has(asset));
});

test('hoodies share the Unlocked primary and three Ace variants only when Ace is enabled', () => {
  assert.deepEqual(Object.keys(ACE_HOODIE_COLORS).sort(),['black','primary','secondary','white']);
  const stock = 'Gear_Undershirt_HoodieSleeveless';
  for (const [color, asset] of Object.entries(ACE_HOODIE_COLORS)) {
    const layers = [field(element('InnerShirt',stock))];
    recolorPlayerAccessories(layers,color,color,{},enable);
    assert.equal(layers[0].loadoutElements[0].itemAssetName,asset);
    assert.equal(equipmentColorVariant(stock.toLowerCase(),color,enable),asset);
  }
  const stockLayers = [field(element('InnerShirt',stock))];
  recolorPlayerAccessories(stockLayers,'black','black',{},{usingUnlockedMod:true});
  assert.equal(stockLayers[0].loadoutElements[0].itemAssetName,stock);
  for (const [color,asset] of Object.entries(ACE_HOODIE_COLORS)) assert.equal(equipmentColorVariant(sleeve,color,enable),asset);
  const loadouts=[field(element('InnerShirt',sleeve))];
  recolorPlayerAccessories(loadouts,'black','accessory',null);
  assert.equal(loadouts[0].loadoutElements[0].itemAssetName,sleeve);
  recolorPlayerAccessories(loadouts,'primary','accessory',null,enable);
  assert.equal(loadouts[0].loadoutElements[0].itemAssetName,ACE_HOODIE_COLORS.primary);
  recolorPlayerAccessories(loadouts,'black','accessory',null,enable);
  assert.equal(loadouts[0].loadoutElements[0].itemAssetName,ACE_HOODIE_COLORS.black);
});

test('cutoff pants keep Ace jersey and pants strings alongside the towel', () => {
  const kit=[element('OuterPants','GearPants_Cutoff'),element('InnerShirt','Undershirt_None'),element('OuterShirt',ACE_ULTRA_TIGHT_SLEEVES),element('Towel','Towel2_South'),element('WaistWear',legacyPantsStrings)];
  const before=structuredClone(kit);
  assert.deepEqual(enforceEquipmentCompatibility(kit,{usingUnlockedMod:true,usingAceEquipmentMod:true}),[]);
  assert.deepEqual(kit,before);
});

test('all 47 verified arm designs write left arm only and leave socks intact', () => {
  const arms=ACE_TATTOO_POOL.filter(item=>item.type==='arm');
  assert.equal(arms.length,47);
  assert.equal(arms.filter(item=>item.value.includes('_Patchwork')).length,10);
  for (const item of arms) {
    const raw={loadouts:[field(element('InnerSocks','Gear_Socks_Mid'))]};
    const plan=rollUnlockedTattoo(()=>0,raw,[item.value],{arm:100,leg:0,both:0},true);
    const change=applyUnlockedTattooPlan(raw,plan);
    assert.equal(change.tattooSides,'left');
    assert.equal(change.tattooAsset,item.value);
    assert.match(change.newItem,/^left arm: \S/);
    assert.equal(raw.loadouts.find(loadout=>loadout.loadoutType==='PlayerOnField').loadoutElements[0].itemAssetName,'Gear_Socks_Mid');
    clearPlayerTattoos(raw);
    assert.ok(!JSON.stringify(raw).includes(item.value));
  }
  assert.throws(() => rollUnlockedTattoo(()=>0,{},[arm],{},false), /available tattoo pool/);
  assert.throws(() => rollUnlockedTattoo(()=>0,{},[leg],{},false), /available tattoo pool/);
});

test('Ace pool defaults agree across Randomizer and Quickstart, and its randomizer tattoo pass keeps socks', () => {
  assert.deepEqual(Object.fromEntries(modPoolEditorCatalog().ace.map(item=>[item.id,item.defaultChance])),
    {undershirts:1,neckwear:1,wristGear:1,waistGear:1,jerseys:1,pants:0,backplates:1,towels:0,facepaint:0,tattoos:30});
  const settings=quickstartSettings({unlocked:true,ace:true});
  assert.deepEqual(settings.randomizer.modPools.ace,normalizeModPools(undefined,10,enable).ace);
  assert.deepEqual(normalizeModPools({_version:2,ace:{jerseys:{chance:20}}}).ace.jerseys,
    {chance:20,items:[ACE_LEGACY_JERSEY_FALLBACK]});
  assert.ok(ACE_TATTOO_POOL.every(item=>item.defaultSelected&&settings.patcher.unlockedTattooSelection.includes(item.value)));
  assert.ok(!Object.hasOwn(settings.randomizer.modPools.ace,'handwarmers'));
  const visual={RawData:JSON.stringify({loadouts:[field(element('InnerSocks','Gear_Socks_High'))]})};
  const change={visualsRow:0,newRawData:visual.RawData,target:{position:'WR',teamIndex:1,team:'Test'}};
  addRandomizerAceTattoos([change],[visual],{chance:100,items:[arm]},mulberry32(17));
  assert.match(visual.RawData,/ArmTattoo/);
  assert.match(visual.RawData,/Gear_Socks_High/);
});

test('an external donor cannot opt the recipient into Ace gear or copy an unverified sock placement', () => {
  const src=field(element('InnerShirt',sleeve),element('NeckWear',necklace),element('WaistWear',legacyPantsStrings),
    element('WaistWearOverride','HandwarmerStyle_Front'),element('OuterShirt',ACE_ULTRA_TIGHT_SLEEVES),element('InnerSocks',leg),
    element('OuterPants','GearPants_Cutoff'),element('Towel','Towel_South'));
  const dst=field(element('InnerShirt','Undershirt_None'),element('WaistWear','Handwarmer_Standard'),element('WaistWearOverride','HandwarmerStyle_Back'),
    element('OuterShirt','Gear_JerseyStyle_Tight'),element('InnerSocks','Gear_Socks_Mid'));
  const visual = outfit => ({RawData:JSON.stringify({loadouts:[outfit]})});
  const ref='1010'.padStart(15,'0')+'0'.repeat(17);
  const donor={Position:'WR',SchoolYear:'Senior',TeamIndex:2,FirstName:'Ace',LastName:'Donor',CharacterVisuals:ref,OverallRating:97};
  const target={...donor,SchoolYear:'Freshman',TeamIndex:1,LastName:'Recipient',OverallRating:65};
  for(const enabled of [false,true]){
    const visuals=[visual(dst)],options={donorPlayerRecords:[donor],donorVisualRecords:[visual(src)],donorVisualsTableId:10,
      donorRows:[0],disableCrossPosition:true,protectOriginalEaPlayers:false,usingAceEquipmentMod:enabled,usingUnlockedMod:true,apply:true};
    const result=patchFreshmanEquipment([target],visuals,10,options);
    assert.equal(result.changes.length,1,JSON.stringify(result.skipped));
    const items=JSON.parse(visuals[0].RawData).loadouts[0].loadoutElements;
    assert.equal(items.some(item=>item.itemAssetName===sleeve),enabled);
    assert.equal(items.some(item=>item.itemAssetName===legacyPantsStrings),enabled);
    assert.equal(items.some(item=>item.itemAssetName==='HandwarmerStyle_Back'),!enabled);
    assert.equal(items.find(item=>item.slotType==='OuterPants')?.itemAssetName,enabled?'GearPants_Cutoff':'GearPants_AboveKnee');
    assert.equal(items.find(item=>item.slotType==='Towel')?.itemAssetName,'Towel_South');
    assert.ok(items.every(item=>item.itemAssetName!==leg));
  }
});

test('automatic Pants Strings do not replace a handwarmer at a 100% pool setting', () => {
  const run = (outfit) => {
    const loadouts=[deepCopy(outfit)],modPools=normalizeModPools({ace:{waistGear:{chance:100}}});
    applyModdedRandomizerEquipment(loadouts,{position:'WR',branding:'nike',overall:90},mulberry32(12),0,undefined,{...enable,modPools});
    return loadouts[0].loadoutElements;
  };
  assert.ok(run(field(element('WaistWear','Handwarmer_None'))).some(item=>item.itemAssetName===legacyPantsStrings));
  const occupied = run(field(element('WaistWear','Handwarmer_Standard')));
  assert.ok(occupied.some(item=>item.itemAssetName==='Handwarmer_Standard'));
  assert.ok(occupied.every(item=>item.itemAssetName!==legacyPantsStrings));
});

test('all 16 Ace leg designs mirror the game save format and preserve socks and leg layers', () => {
  const legs = ACE_TATTOO_POOL.filter(item=>item.type==='leg');
  assert.equal(legs.length,16);
  assert.equal(legs.filter(item=>item.value.startsWith('LegTattoo_Ace_Pair')).length,3);
  for(const item of legs){
    const gear=field(element('InnerSocks','Gear_Socks_Low'),element('InnerPants','BottomBase_Tights'));
    const before=structuredClone(gear.loadoutElements),raw={loadouts:[gear]};
    const plan=rollUnlockedTattoo(()=>0,raw,[item.value],{arm:0,leg:100,both:0},true);
    assert.ok(applyUnlockedTattooPlan(raw,plan));
    const base=raw.loadouts.find(loadout=>loadout.loadoutCategory==='Base');
    const tattoos=base.loadoutElements.filter(element=>element.slotType.endsWith('LegTattoo'));
    assert.deepEqual(tattoos.map(e=>[e.slotType,e.itemAssetName,e.itemInstanceTag]),[
      ['LeftLegTattoo',item.value,item.value],['RightLegTattoo',item.value,item.value]
    ]);
    assert.deepEqual(gear.loadoutElements,before);
    clearPlayerTattoos(raw);
    assert.ok(!JSON.stringify(raw).includes(item.value));
    assert.deepEqual(gear.loadoutElements,before);
  }
});

test('Mapper writes and removes the paired Ace leg design without touching the sock slot', () => {
  const library=mapperCatalog(mods),asset='LegTattoo_Ace_PairFaithAndFamily';
  const gear=field(element('InnerSocks','Gear_Socks_Low'),element('InnerPants','BottomBase_Tights'));
  const raw={loadouts:[gear]},player={row:1,team:'East Point',teamIndex:1,player:'Trey Dugans',position:'WR',rawData:JSON.stringify(raw)};
  const id='catalog:LeftLegTattoo:'+asset;
  const assignment=buildMapperPreview([player],library,[{action:'copy',replacementId:id,scope:'all'}]);
  assert.equal(assignment.blocked.length,0);
  const changed=assignment.changes[0];
  assert.deepEqual(changed.edits.map(edit=>edit.slot),['LeftLegTattoo','RightLegTattoo']);
  assert.ok(changed.edits.every(edit=>edit.after.itemAssetName===asset&&edit.after.itemInstanceTag===asset));
  const removed=buildMapperPreview([{...player,rawData:changed.newRawData}],library,[{action:'replace',sourceId:id,replacementId:'empty:LeftLegTattoo',scope:'all'}]);
  assert.equal(removed.blocked.length,0);
  const after=JSON.parse(removed.changes[0].newRawData);
  assert.ok(!JSON.stringify(after).includes(asset));
  assert.deepEqual(after.loadouts.find(loadout=>loadout.loadoutType==='PlayerOnField'),gear);
});

test('Mapper treats all four hoodies as one family and labels the Unlocked primary variant only with Ace', () => {
  const library=mapperCatalog(mods);
  const primary=ACE_HOODIE_COLORS.primary,black=ACE_HOODIE_COLORS.black;
  assert.deepEqual(mapperItemPresentation(library,'InnerShirt',primary),{name:'Sleeveless Hoodie Primary',source:'Unlocked'});
  assert.deepEqual(equipmentItem(primary,enable).semantic.colors,['primary']);
  assert.deepEqual(equipmentItem(primary,{usingUnlockedMod:true}).semantic.colors,[]);
  const reportPlayer=(items)=>({row:1,team:'East Point',player:'Test Player',position:'WR',rawData:JSON.stringify({loadouts:[field(...items)]})});
  const currentVariant=reportPlayer([element('InnerShirt',primary)]);
  const removed=buildMapperPreview([currentVariant],library,[{action:'replace',sourceId:'catalog:InnerShirt:'+black,
    replacementId:'empty:InnerShirt',matchMode:'item',scope:'all'}]);
  assert.equal(removed.changes.length,1);
  const primaryWrist='GearWrist_wristTapedNormal_TeamColor';
  const assigned=buildMapperPreview([reportPlayer([element('LeftWristWear',primaryWrist)])],library,
    [{action:'copy',replacementId:'catalog:InnerShirt:'+black,colorMode:'accessory',scope:'all'}]);
  assert.equal(assigned.changes[0].edits[0].after.itemAssetName,primary);
});

test('Apple Watch uses a single compatible wrist', () => {
  const watch='GearWrist_Ace_Applewatch';
  const poolSettings=normalizeModPools({ace:{wristGear:{chance:100,items:[watch]},waistGear:{chance:0}}},10,enable);
  const run=(outfit,modPools)=> {
    const kits=[outfit];
    applyModdedRandomizerEquipment(kits,{position:'WR',branding:'nike',overall:90},mulberry32(12),0,undefined,{...enable,modPools});
    return outfit.loadoutElements;
  };
  const freeWrist=run(field(element('LeftWristWear','GearWrist_wristTapedNormal_White')),poolSettings);
  assert.deepEqual(freeWrist.filter(item=>item.itemAssetName===watch).map(item=>item.slotType),['RightWristWear']);
  const fullSleeve='GearArmSleeve_Full_sleeveLongUnderarmor_normal_Black';
  const covered=run(field(element('LeftArmWear',fullSleeve),element('RightArmWear',fullSleeve)),poolSettings);
  assert.ok(covered.every(item=>item.itemAssetName!==watch));
});

test('removed Ace handwarmers cannot be assigned, and older pool settings and Patcher cleanup still work', () => {
  const assets=Object.keys(MapperEditor.retiredEquipment).filter(MapperEditor.isRetiredAceHandwarmer);
  assert.equal(assets.length,6);
  const library=mapperCatalog({...mods,eljax:true});
  const removable=removalCatalog();
  for(const asset of assets){
    assert.ok(!library.items.some(item=>item.asset===asset));
    assert.ok(!removable.some(item=>item.value===asset));
    assert.throws(()=>buildMapperPreview([],library,[{action:'copy',replacementId:'catalog:WaistWear:'+asset,scope:'all'}]),
      /removed from Ace’s Equipment Additions/);
  }
  assert.ok(library.items.some(item=>item.asset==='Handwarmer_Standard_Logo'));
  const wristGear={chance:52,items:['GearWrist_Ace_Applewatch']};
  const old={_version:2,ace:{wristGear,handwarmers:{chance:100,items:assets}}};
  const normalized=normalizeModPools(old);
  assert.deepEqual(normalized.ace.wristGear,wristGear);
  assert.ok(!Object.hasOwn(normalized.ace,'handwarmers'));
  assert.deepEqual(old.ace.handwarmers.items,assets);
  const outfits=assets.map(asset=>field(element('WaistWear',asset)));
  assert.equal(removeHandwarmers(outfits).length,6);
  assert.ok(outfits.every(outfit=>outfit.loadoutElements[0].itemAssetName==='Handwarmer_None'));
});

test('every available accessory color target carries its requested palette tag across mod combinations', () => {
  const origins=['unlocked','raw','eljax','ace'],colors=['white','black','primary','secondary'];
  for(let flags=0;flags<16;flags++){
    const active=origin=>!origins.includes(origin)||Boolean(flags&(1<<origins.indexOf(origin)));
    if(active('ace')&&!active('unlocked'))continue;
    const options={usingUnlockedMod:active('unlocked'),usingRawAccessoriesMod:active('raw'),
      usingEquipmentTruckMod:active('eljax'),usingAceEquipmentMod:active('ace')};
    for(const base of EQUIPMENT_ITEMS){
      const item=equipmentItem(base.itemName,options);
      if(!active(item.origin))continue;
      for(const theme of colors){
        const target=equipmentItem(equipmentColorVariant(item.itemName,theme,options),options);
        if(target&&active(target.origin))assert.ok(target.semantic.colors.includes(theme),item.itemName+' → '+target.itemName+' ('+theme+')');
      }
    }
  }
});

test('AEA 1.80 adds the new menu items and moves legacy jersey rolls to Unlocked Rolled Lowest', () => {
  const catalog=mapperCatalog(mods), noAce=mapperCatalog({confirmed:true,unlocked:true});
  for(const [slot,asset,label] of [
    ['Shoulderpads','Ace_High_Roll_Pads','High Roll Pads'],
    ['InnerShirt','Gear_Undershirt_Ace_RelaxedShortSleeve','Relaxed Short Sleeve Tee White'],
    ['FacePaint','FaceMarks_Ace_White_EyePaint','Eye Paint White']
  ]){
    const id='catalog:'+slot+':'+asset;
    assert.equal(catalog.items.find(item=>item.id===id)?.name,label);
    assert.equal(noAce.items.some(item=>item.id===id),false);
  }
  const legacy=catalog.items.find(item=>item.asset===ACE_ULTRA_TIGHT_SLEEVES);
  assert.match(legacy.assignmentIssue,/retired/);
  assert.ok(!catalog.groups.some(group=>group.asset===legacy.asset));
  const zero={chance:0,items:[ACE_ULTRA_TIGHT_SLEEVES],rollGroups:[{chance:7,items:[ACE_ULTRA_TIGHT_SLEEVES]}]};
  for(const options of [{},enable]){
    const pools=normalizeModPools({_version:2,ace:{jerseys:zero}},10,options);
    assert.deepEqual(pools.ace.jerseys,{chance:0,items:[ACE_LEGACY_JERSEY_FALLBACK],rollGroups:[{chance:7,items:[ACE_LEGACY_JERSEY_FALLBACK]}]});
  }
  const configuration=quickstartSettings({unlocked:true,ace:true}).randomizer.modPools.ace;
  assert.equal(configuration.highRollPads.chance,1);
  assert.equal(configuration.relaxedShortSleeve.chance,0);
  assert.equal(configuration.whiteFaceMarks.chance,1);
});

test('AEA 1.80 tees preserve the original White ID and share verified color variants', () => {
  const base = 'Gear_Undershirt_Ace_RelaxedShortSleeve';
  const tees = [
    ['white', base, 'White', 18197118],
    ['black', base + '_Black', 'Black', 34667170],
    ['primary', base + '_Primary', 'Primary Color', 63367140],
    ['secondary', base + '_Secondary', 'Secondary Color', 62218734]
  ];
  const library = mapperCatalog(mods);
  const withoutAce = mapperCatalog({confirmed:true,unlocked:true});
  for (const [color, asset, colorLabel, itemId] of tees) {
    const item = equipmentItem(asset, enable);
    assert.equal(item.itemId, itemId);
    assert.deepEqual(item.slots, ['InnerShirt']);
    assert.deepEqual(item.semantic.colors, [color]);
    const mapperId = 'catalog:InnerShirt:' + asset;
    assert.equal(library.items.find(row => row.id === mapperId)?.name, 'Relaxed Short Sleeve Tee ' + colorLabel);
    assert.ok(!withoutAce.items.some(row => row.id === mapperId));
    for (const [theme, result] of tees) assert.equal(equipmentColorVariant(asset, theme, enable), result);
    assert.equal(equipmentColorVariant(asset, 'white', {usingUnlockedMod:true}), null);
    const kit = [field(element('InnerShirt', base))];
    recolorPlayerAccessories(kit, color, color, {}, enable);
    assert.equal(kit[0].loadoutElements[0].itemAssetName, asset);
  }
  const defaultPool = quickstartSettings({unlocked:true,ace:true}).randomizer.modPools.ace.relaxedShortSleeve;
  assert.deepEqual(defaultPool, {chance:0,items:tees.map(([, asset]) => asset)});
  const saved = {chance:5,items:[base]};
  const restored = normalizeModPools({_version:2,ace:{relaxedShortSleeve:saved}},10,enable);
  assert.deepEqual(restored.ace.relaxedShortSleeve, saved);
});
