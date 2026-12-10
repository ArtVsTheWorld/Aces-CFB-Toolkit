import assert from 'node:assert/strict';
import test from 'node:test';
import { cleatCatalog, cleatCatalogItem, SHOE_MODEL_SLOT_IDS, SHOE_MODEL_SLOTS } from '../src/main/tools/equipment/cleatCatalog.js';
import { equipmentColorVariant, equipmentDisplayName } from '../src/main/tools/equipment/catalog.js';
import { chooseAutomaticCleat, cleatEligible, cleatHeightWeights, createCleatOutfitter } from '../src/main/tools/equipment/core/cleatPolicy.js';
import { applyUnlockedRandomizerEquipment, mulberry32 } from '../src/main/tools/equipment/core/patcher.js';
import { mapperCatalog } from '../src/main/tools/equipmentMapper/catalog.js';
import { buildMapperPreview } from '../src/main/tools/equipmentMapper/core.js';

const active = {usingUnlockedMod:true};
const duplicateAssets = [
  [59123169,'GearFootwear_shoe_low_NikeVaporUntouchablePro','GearFootwear_shoe_low_NikeVaporUntouchablePro_v3'],
  [38750310,'GearFootwear_shoe_low_Jordan5_99Club','GearFootwear_shoe_low_Jordan5_99Club2']
];
const vapor = 'GearFootwear_shoe_low_NikeVaporEdge';
const speed = 'GearFootwear_shoe_low_NikeEdgeSpeed3062';
const advanced = 'GearFootwear_shoe_low_NikeVaporEdgePro3602';
const foam = 'GearFootwear_shoeLowVintage_nike';
const jordans = 'GearFootwear_shoe_mid_AirJordanRetro1';
const kit = itemAssetName => ({loadoutType:'PlayerOnField',loadoutElements:SHOE_MODEL_SLOTS.map(slotType=>({slotType,itemAssetName}))});
const donor = (row,asset) => ({row,visuals:{loadouts:[kit(asset)]}});
const assets = outfit => outfit.loadoutElements.filter(item=>SHOE_MODEL_SLOTS.includes(item.slotType)).map(item=>item.itemAssetName);

test('stock and Unlocked preserve exact shoe keys, metadata, and both reused ID pairs', () => {
  assert.equal(cleatCatalog().length,118);
  assert.equal(cleatCatalog(active).length,120);
  assert.equal(cleatCatalog(active).filter(item=>item.assetSource==='vanilla'&&item.origin==='unlocked').length,13);
  assert.deepEqual(SHOE_MODEL_SLOT_IDS,{LeftShoe:10,RightShoe:11});
  for (const [id,stock,added] of duplicateAssets) {
    assert.equal(cleatCatalogItem(stock).catalogId,id);
    assert.equal(cleatCatalogItem(added),undefined);
    assert.equal(cleatCatalogItem(stock,active).catalogId,id);
    assert.equal(cleatCatalogItem(added,active).catalogId,id);
    assert.equal(cleatCatalogItem(added.toLowerCase(),active),undefined);
  }
  assert.equal(cleatCatalogItem(vapor).height,'low');
  assert.equal(cleatCatalogItem(vapor,active).height,'mid');
  assert.equal(cleatCatalogItem('GearFootwear_shoe_high_AdidasAdizeroChaos2').height,'low');
  assert.equal(cleatCatalogItem('GearFootwear_shoe_low_NikeVaporUntouchablePro3').height,'mid');
  assert.equal(cleatCatalogItem(foam).automatic,false);
  assert.equal(cleatCatalogItem(foam,active).automatic,true);
  assert.match(equipmentDisplayName(foam),/Vintage/);
  assert.match(equipmentDisplayName(foam,active),/Foamposite/);
  assert.equal(equipmentColorVariant(foam,'black',active),null);
});

test('automatic height weights redistribute for the exact brand and never fill disallowed heights', () => {
  assert.deepEqual(cleatHeightWeights('LEDGE'),{low:85,mid:12,high:3});
  assert.deepEqual(cleatHeightWeights('OL'),{mid:75,high:25});
  assert.deepEqual(cleatHeightWeights('  P '),{low:100});
  const stock = cleatCatalog(), rolls = [0,.10,.95,.999];
  for (const [branding,position,height] of [['JordanBrand','LT','mid'],['New Balance','CB','low'],['New Balance','LG','mid']]) {
    for (const roll of rolls) assert.equal(chooseAutomaticCleat(stock,{branding,position},()=>roll)?.height,height);
  }
  assert.equal(chooseAutomaticCleat(stock,{branding:'Pony',position:'LT'},()=>0),undefined);
  const target={branding:'Nike',position:'DT'}, rng=mulberry32(1845900174), counts={low:0,mid:0,high:0};
  for(let i=0;i<10000;i++) counts[chooseAutomaticCleat(stock,target,rng).height]++;
  assert.ok(Math.abs(counts.low-8500)<180&&Math.abs(counts.mid-1200)<130&&Math.abs(counts.high-300)<65,JSON.stringify(counts));
});

test('a common donor model uses a less-used verified donor pair, and no match preserves the original', () => {
  const popular=donor(1,speed), rare=donor(2,advanced), target={branding:'Nike',position:'CB'};
  const original=kit(vapor), outfit=createCleatOutfitter({});
  const onField=[{...original,loadoutElements:[...original.loadoutElements,
    {slotType:'LeftShoeOverride',itemAssetName:'LeaveOverride'},{slotType:'LeftSpat',itemAssetName:'LeaveSpat'}]}];
  const usage={common:family=>family===speed,count:family=>family===speed?15:3};
  const result=outfit(onField,target,[popular,rare],[popular],()=>0,usage);
  assert.deepEqual(assets(onField[0]),[advanced,advanced]);
  assert.ok(result.audits.every(item=>item.donorRow===2&&item.reason.includes('team variety')));
  assert.equal(onField[0].loadoutElements.find(item=>item.slotType==='LeftShoeOverride').itemAssetName,'LeaveOverride');
  assert.equal(onField[0].loadoutElements.find(item=>item.slotType==='LeftSpat').itemAssetName,'LeaveSpat');
  outfit(onField,target,[popular,rare],[popular],()=>0,{...usage,common:()=>false});
  assert.deepEqual(assets(onField[0]),[speed,speed]);
  outfit(onField,{branding:'Pony',position:'OL'},[popular,rare],[],()=>0);
  assert.deepEqual(assets(onField[0]),[speed,speed]);
  outfit(onField,{branding:'Jordan',position:'OL'},[],[],()=>0);
  assert.ok(assets(onField[0]).every(asset=>cleatEligible(cleatCatalogItem(asset),{branding:'Jordan',position:'OL'})));
  for (const asset of [foam,'GearFootwear_shoeLowVintage_pony']) {
    const archived=[kit(asset)];
    assert.deepEqual(outfit(archived,target,[rare],[rare],()=>0).audits,[]);
    assert.deepEqual(assets(archived[0]),[asset,asset]);
  }
});

test('an explicit pool carries its chosen item and rate through the same position and brand checks', () => {
  const onlyFoam = {cleats:{chance:100,items:[foam]}};
  const tryPool = (position,branding,options,asset=vapor,settings=onlyFoam) => {
    const loadouts=[kit(asset)];
    applyUnlockedRandomizerEquipment(loadouts,{position,branding},()=>0,0,undefined,settings,true,options,
      options.usingUnlockedMod ? 'unlocked' : 'vanilla');
    return assets(loadouts[0]);
  };
  assert.deepEqual(tryPool('CB','Nike',active),[foam,foam]);
  assert.deepEqual(tryPool('OL','Nike',active),[vapor,vapor]);
  assert.deepEqual(tryPool('CB','Jordan',active),[vapor,vapor]);
  assert.deepEqual(tryPool('CB','Nike',{}),[vapor,vapor]);
  assert.deepEqual(tryPool('CB','Nike',active,vapor,{cleats:{chance:0,items:[foam]}}),[vapor,vapor]);
});

test('Mapper keeps the two reused IDs independent, allows explicit Review choices, and rejects Vintage assignments', () => {
  const vanilla = mapperCatalog({confirmed:true}), unlocked = mapperCatalog({confirmed:true,unlocked:true});
  const ruleFor = asset => ({action:'copy',scope:'all',replacementId:'catalog:LeftShoe:'+asset,
    pairSides:true,replacementPairId:'catalog:RightShoe:'+asset});
  const row = (brand,asset) => ({row:0,team:'Team',player:'Test Player',position:'WR',branding:brand,rawData:JSON.stringify({loadouts:[kit(asset)]})});
  for(const [id,a,b] of duplicateAssets) for(const asset of [a,b]) {
    const library = asset===a ? vanilla : unlocked;
    const variants = library.items.filter(item=>item.asset===asset);
    assert.equal(variants.length,2);
    assert.ok(variants.every(item=>item.catalogId===id));
    const branding = asset===a && id===38750310 ? 'jordan' : 'nike';
    const plan = buildMapperPreview([row(branding,branding==='nike'?speed:jordans)],library,[ruleFor(asset)]);
    assert.equal(plan.blocked.length,0);
    assert.equal(plan.changes.length,1);
    assert.deepEqual(assets(JSON.parse(plan.changes[0].newRawData).loadouts[0]),[asset,asset]);
  }
  const oldPair = vanilla.items.filter(item=>item.asset===foam);
  assert.ok(oldPair.every(item=>item.assignmentIssue&&item.copyable));
  assert.throws(()=>buildMapperPreview([row('nike',speed)],vanilla,[ruleFor(foam)]),/existing outfits only/);
});
