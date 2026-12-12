import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { DEFAULT_LOWER_JERSEY_CAPS, DEFAULT_CUTOFF_PANTS_CAPS, normalizeUniformCaps, buildUniformStylePlan } from "../src/main/tools/equipment/core/unlockedUniforms.js";
import { CUTOFF_PANTS, STANDARD_LOWEST_JERSEYS } from "../src/main/tools/equipment/core/uniformCompatibility.js";
import { hasNoUndershirt, lowestJerseyFit } from "../src/main/tools/equipment/core/lowestJerseyFit.js";
import { makeLowestHoodiePlan, lowestHoodieAllowance } from "../src/main/tools/equipment/core/lowestHoodies.js";
import { applyGlobalEquipmentFixes } from "../src/main/tools/equipment/core/globalFixes.js";
import { enforceEquipmentCompatibility } from "../src/main/tools/equipment/core/compatibility.js";
import { generatedItemConflict } from "../src/main/tools/equipment/core/generatedCompatibility.js";
import { normalizeEquipmentOptions } from "../src/main/tools/equipment/runner.js";
import { EQUIPMENT_ITEMS, equipmentItem, equipmentDisplayName, canGenerateItem } from "../src/main/tools/equipment/catalog.js";
import { modPoolDefinitions } from "../src/main/tools/equipment/core/modPools.js";
import { applyModdedRandomizerEquipment, mulberry32, preferLowestCompressionTee } from "../src/main/tools/equipment/core/patcher.js";
import { quickstartSettings } from "../src/main/tools/equipmentQuickstart/runner.js";
import { simplifyQuickstartSleeves } from "../src/main/tools/equipmentQuickstart/sleeveStyling.js";

const e = (slotType, itemAssetName) => ({ slotType, itemAssetName, preserve: "metadata" });
const outfit = (jersey = "Gear_JerseyStyle_RolledLow", pants = "GearPants_AboveKnee", base = "BottomBase_None", shirt = "Gear_Undershirt_CompressionTCrewSleeveless") => [e("OuterShirt", jersey), e("OuterPants", pants), e("InnerPants", base), e("InnerShirt", shirt), e("LeftShoe", "KeepMe"), e("LeftArmTattoo", "KeepTattoo")];
const raw = elements => JSON.stringify({ preserved: true, loadouts: [{ loadoutType: "PlayerOnField", loadoutElements: elements }, { loadoutType: "Base", loadoutElements: [e("RightArmTattoo", "KeepTattoo")] }] });
const ref = row => (10).toString(2).padStart(15, "0") + row.toString(2).padStart(17, "0");
const player = (row, position = "WR", team = 1) => ({ FirstName: "Player", LastName: String(row), Position: position, SchoolYear: "Freshman", TeamIndex: team, IsNIL: false, CharacterBodyType: "Standard", CharacterVisuals: ref(row), RedshirtStatus: "Eligible", OverallRating: 70 });
const get = (record, slot) => JSON.parse(record.RawData).loadouts[0].loadoutElements.find(element => element.slotType === slot)?.itemAssetName;
const visual = elements => ({ isEmpty: false, RawData: raw(elements) });
function run(players, visuals, options = {}) { return applyGlobalEquipmentFixes(players, visuals, 10, { seed: 201, ...options }); }
const caps = value => Object.fromEntries(Object.keys(DEFAULT_LOWER_JERSEY_CAPS).map(group => [group, value]));

test("v20.1 defaults are opt-in, retain old configs, and use the requested position caps", () => {
  const value = normalizeEquipmentOptions({}, false);
  assert.equal(value.lowerRolledJerseyFix, false); assert.equal(value.cutoffPantsFix, false); assert.equal(value.replaceStandardWithCutoff, false);
  assert.equal(value.lowerJerseyCaps.OL, 0); assert.equal(value.lowerJerseyCaps.EDGE, 100); assert.equal(value.lowerJerseyCaps.DT, 0);
  assert.equal(value.lowerJerseyCaps.QB, 100); assert.equal(value.lowerJerseyCaps.WR, 100); assert.equal(value.lowerJerseyCaps.LB, 100);
  assert.equal(value.cutoffPantsCaps.WR, 10); assert.equal(value.cutoffPantsCaps.CB, 10); assert.equal(value.cutoffPantsCaps.QB, 0); assert.equal(value.cutoffPantsCaps.FS, 10); assert.equal(value.cutoffPantsCaps.SS, 10);
  assert.equal(normalizeEquipmentOptions({ lowerRolledJerseyFix: true, cutoffPantsFix: true }, true).lowerRolledJerseyFix, false);
  assert.deepEqual(normalizeEquipmentOptions(JSON.parse(JSON.stringify(value)), false).cutoffPantsCaps, value.cutoffPantsCaps);
  for (const number of [-1, 101, 1.5, "5", "", null]) assert.throws(() => normalizeUniformCaps({ WR: number }, DEFAULT_CUTOFF_PANTS_CAPS, "Cutoff"), /whole/);
  assert.throws(() => normalizeUniformCaps({ INVALID: 5 }, DEFAULT_CUTOFF_PANTS_CAPS, "Cutoff"), /unknown/);
});
test("lower jersey replaces the two requested styles and covers empty shirts without touching other gear", () => {
  const players = [player(0), player(1), player(2)], visuals = ["Gear_Low_TuckedUndershirt","Gear_JerseyStyle_RolledLow","Gear_JerseyStyle_Rolled"].map(jersey=>visual(outfit(jersey,undefined,undefined,"Undershirt_None")));
  const before = structuredClone(visuals), result = run(players, visuals, { lowerRolledJerseyFix: true });
  assert.equal(get(visuals[0], "OuterShirt"), "Gear_JerseyStyle_RolledLowest"); assert.equal(get(visuals[1], "OuterShirt"), "Gear_JerseyStyle_RolledLowest_Untucked");
  assert.equal(visuals[2].RawData, before[2].RawData);
  assert.equal(result.lowerJerseyChanges.length, 4);
  for (const index of [0, 1]) {
    const expected = JSON.parse(before[index].RawData);
    expected.loadouts[0].loadoutElements[0].itemAssetName = get(visuals[index], "OuterShirt");
    expected.loadouts[0].loadoutElements[3] = {slotType:"InnerShirt",itemAssetName:"G_CompressionT_Crew_ShortSleeve_Basic_WHI"};
    assert.deepEqual(JSON.parse(visuals[index].RawData), expected);
  }
});

test("the Unlocked lowest jersey pool rolls once at 32%, including defensive ends, fullbacks and kickers", () => {
  const jersey = "Gear_JerseyStyle_SleeveTight", empty = "Undershirt_None", [plain, untucked] = STANDARD_LOWEST_JERSEYS;
  const add = ({position="WR", ace=false, unlocked=true, jerseyChance=.319, variant=0, pants, shirt=empty}={}) => {
    const elements = outfit(jersey,pants,undefined,shirt), calls = [];
    const choices = Object.fromEntries(["unlocked","ace"].map(origin=>[origin,Object.fromEntries(modPoolDefinitions()[origin]
      .filter(category=>category.id!=="lowestJerseys").map(category=>[category.id,{chance:0,items:[]}]))]));
    const opts = normalizeEquipmentOptions({usingVanillaPool:false,usingUnlockedMod:unlocked,usingAceEquipmentMod:ace,modPools:choices},true);
    const loadouts = [{loadoutType:"PlayerOnField",loadoutElements:elements}];
    const jerseyRoll=()=>{calls.push(true);return calls.length===1?jerseyChance:variant;};
    applyModdedRandomizerEquipment(loadouts,{position},()=>.9,.1,null,opts,jerseyRoll);
    return {jersey:loadouts[0].loadoutElements[0].itemAssetName,calls:calls.length,shirt:elements.find(element=>element.slotType==='InnerShirt').itemAssetName};
  };
  const covered = 'G_CompressionT_Crew_ShortSleeve_Basic_WHI';
  assert.deepEqual(add(),{jersey:plain,calls:2,shirt:covered});
  assert.deepEqual(add({variant:.9}),{jersey:untucked,calls:2,shirt:covered});
  assert.deepEqual(add({jerseyChance:.32}),{jersey,calls:1,shirt:empty});
  assert.equal(add({unlocked:false}).jersey,jersey);
  for (const position of ["QB","HB","TE","MLB","CB","FS","SS","LE","RE","LEDG","REDG","DE","FB","K"]) assert.equal(add({position}).jersey,plain);
  for (const position of ["LT","DT","P"]) assert.deepEqual(add({position}),{jersey,calls:0,shirt:empty});
  const relaxed = "G_CompressionT_Crew_ShortSleeve_99Club_B_GOL";
  const stock = "Gear_Undershirt_CompressionTCrewSleeveless_White";
  assert.equal(add({shirt:relaxed}).shirt,covered);
  assert.equal(add({shirt:relaxed,ace:true}).shirt,relaxed);
  assert.equal(add({shirt:stock}).shirt,covered);
  assert.equal(add({shirt:stock,ace:true}).shirt,'Gear_Undershirt_Ace_Compression_White');
  assert.equal(add({shirt:"UnidentifiedDonorShirt"}).jersey,jersey);
  assert.equal(add({shirt:"Gear_Undershirt_Ace_Compression_White",ace:true}).jersey,plain);
  const hoodie = "Gear_Undershirt_HoodieSleeveless";
  assert.equal(add({shirt:hoodie,pants:CUTOFF_PANTS}).jersey,jersey);
  assert.equal(add({shirt:hoodie,pants:CUTOFF_PANTS,ace:true}).jersey,plain);
  assert.equal(add({shirt:hoodie,ace:true,variant:.9}).jersey,plain);
});

test("Unlocked redistributes Lowest jersey rolls after the 2% hoodie allowance and limits hoodies to Rolled Lowest",()=>{
  const [plain,untucked]=STANDARD_LOWEST_JERSEYS, options={usingUnlockedMod:true};
  const full=EQUIPMENT_ITEMS.find(item=>/^Arm Sleeve Full /.test(item.displayName)&&item.slots.includes("LeftArmWear"));
  const blocked=outfit('Gear_JerseyStyle_RolledLow',undefined,undefined,'Undershirt_None').concat(e('LeftArmWear',full.itemName));
  assert.equal(lowestJerseyFit(blocked,untucked,{...options,allowLowestHoodie:true}),null);
  assert.equal(lowestJerseyFit(blocked,plain,options),null);
  const tee='G_CompressionT_Crew_ShortSleeve_Basic_WHI';
  const changes=[];
  const append=(elements,more)=>changes.push({visualsRow:changes.length,target:{position:'WR'},raw:raw(elements),...more});
  for(let i=0;i<98;i++)append(outfit(plain,undefined,undefined,tee),{lowestFits:[{index:0,jersey:plain}]});
  for(let i=0;i<25;i++)append(blocked,{lowestAlternate:{request:plain}});
  for(let i=0;i<25;i++)append(outfit(undefined,undefined,undefined,tee),{lowestAlternate:{spare:untucked}});
  const plan=makeLowestHoodiePlan(changes,change=>change.raw,options,mulberry32(201));
  assert.equal(plan.hoodies.size,2);
  assert.equal(plan.regular.size,23);
  assert.equal(plan.covered.size,121);
  assert.equal(lowestHoodieAllowance(48),0);
  assert.equal(lowestHoodieAllowance(49),1);
  assert.equal(lowestHoodieAllowance(plan.covered.size),2);
  assert.ok([...plan.hoodies.values()].every(p=>p.fits.every(fit=>fit.jersey===plain&&/hoodie/i.test(fit.shirt))));
  assert.ok([...plan.regular.values()].every(p=>p.fits.every(fit=>fit.jersey===untucked&&fit.shirt===tee)));
});

test("AEA Lowest coverage rolls about 20% compatible compression tees and keeps them through Quickstart styling",()=>{
  const [plain]=STANDARD_LOWEST_JERSEYS, base="Gear_Undershirt_Ace_Compression_White";
  const compression="G_CompressionT_Crew_ShortSleeve_Basic_WHI";
  const options={usingUnlockedMod:true,usingAceEquipmentMod:true,preferLowestCompressionTee:true};
  const half=EQUIPMENT_ITEMS.find(item=>/^Arm Sleeve Half /.test(item.displayName)&&item.slots.includes("LeftArmWear"));
  const full=EQUIPMENT_ITEMS.find(item=>/^Arm Sleeve Full /.test(item.displayName)&&item.slots.includes("LeftArmWear"));
  const elements=outfit(plain,undefined,undefined,"Undershirt_None");
  elements.push(e("LeftArmWear",half.itemName));
  assert.equal(lowestJerseyFit(elements,plain,options).shirt,compression);
  assert.equal(lowestJerseyFit(elements,plain,{...options,preferLowestCompressionTee:false}).shirt,base);
  elements.at(-1).itemAssetName=full.itemName;
  assert.equal(lowestJerseyFit(elements,plain,options).shirt,base);
  const loadout=[{loadoutType:"PlayerOnField",loadoutElements:outfit(plain,undefined,undefined,compression).concat(e("LeftArmWear",half.itemName))}];
  assert.equal(simplifyQuickstartSleeves(structuredClone(loadout),options)[0]?.newItem,base);
  assert.deepEqual(simplifyQuickstartSleeves(loadout,{...options,lowestFits:[{index:0,jersey:plain,addedCompressionTee:true}]}),[]);
  const rolls=Array.from({length:10000},(_,row)=>preferLowestCompressionTee(2630702,row)).filter(Boolean).length;
  assert.ok(rolls>=1900&&rolls<=2100,rolls);
  const oldPreset=normalizeEquipmentOptions({modPools:{_version:2,unlocked:{lowestJerseys:{chance:5}}}},true);
  assert.equal(oldPreset.modPools.unlocked.lowestJerseys.chance,5);
});

test("Quickstart cutoff adjustments use Rolled Jersey Low when the outfit needs a compatible jersey", () => {
  const visuals = [visual(outfit("Gear_JerseyStyle_SleeveTight","GearPants_AboveKnee",undefined,"Undershirt_None"))];
  const {patcher} = quickstartSettings({unlocked:true,protectOriginalEaPlayers:false});
  const result = run([player(0)],visuals,{...patcher,cutoffPantsCaps:caps(100)});
  assert.equal(result.lowerJerseyChanges.length,0);
  assert.equal(get(visuals[0],"OuterShirt"),"Gear_JerseyStyle_RolledLow");
  assert.equal(get(visuals[0],"OuterPants"),CUTOFF_PANTS);
});

test("lower jerseys and cutoffs plan compatible covered outfits before recoloring",()=>{
  const players=[{...player(0),CharacterBodyType:'Thin'}],visuals=[visual(outfit('Gear_JerseyStyle_RolledLow','GearPants_AboveKnee','BottomBase_None','Undershirt_None'))];
  const result=run(players,visuals,{rolledJerseyFix:true,undershirtColor:'black',lowerRolledJerseyFix:true,cutoffPantsFix:true,cutoffPantsCaps:caps(100),unlockedRecolorFix:true,unlockedColorTheme:'white',teamNames:new Map([[1,'San Jose State']])});
  assert.equal(get(visuals[0],'OuterShirt'),'Gear_JerseyStyle_RolledLowest_Untucked');
  assert.equal(get(visuals[0],'OuterPants'),CUTOFF_PANTS);
  assert.equal(get(visuals[0],'InnerShirt'),'G_CompressionT_Crew_ShortSleeve_Basic_WHI');
  assert.equal(result.rolledJerseyChanges.length,0);
  assert.equal(result.lowerJerseyChanges.length,2);
  assert.equal(result.cutoffPantsChanges.length,1);
  const source=fs.readFileSync(new URL('../src/main/tools/equipment/core/globalFixes.js',import.meta.url),'utf8');assert.ok(source.indexOf('if (rolledJerseyFix)')<source.indexOf('const uniformChanges ='));assert.ok(source.indexOf('const uniformChanges =')<source.indexOf('const recolored = recolorFinalOutfits('));assert.ok(source.indexOf('const tattooChange = applyUnlockedTattooPlan')<source.indexOf('const uniformChanges ='));
});
test("repairing existing Lowest styles allows at most two bare players per hundred by eligible body type",()=>{
  for(const ace of [false,true]){
    const jerseys=ace?[...STANDARD_LOWEST_JERSEYS,'Gear_JerseyStyle_HighRoll']:STANDARD_LOWEST_JERSEYS;
    const bodies=['Standard','Muscular','Thin','Heavy','Freshman'];
    const players=bodies.flatMap((CharacterBodyType,i)=>Array.from({length:100},(_,j)=>({...player(i*100+j),CharacterBodyType})));
    const visuals=players.map((_,row)=>visual(outfit(jerseys[row%jerseys.length],undefined,undefined,row%100===0?'G_CompressionT_Crew_ShortSleeve_Basic_BLA':'Undershirt_None')));
    run(players,visuals,{usingUnlockedMod:true,usingAceEquipmentMod:ace,rolledJerseyFix:true});
    for(const [index,body] of bodies.entries()){
      const start=index*100;
      assert.equal(get(visuals[start],'InnerShirt'),'G_CompressionT_Crew_ShortSleeve_Basic_BLA');
      assert.equal(visuals.slice(start,start+100).filter(v=>hasNoUndershirt(get(v,'InnerShirt'))).length,
        ['Standard','Muscular'].includes(body)?2:0);
    }
  }
});
test("cutoff-only keeps an existing bare outfit with Ace and requires a covered fit with Unlocked alone",()=>{
  const [plain]=STANDARD_LOWEST_JERSEYS;
  for(const ace of [false,true]){
    const elements=outfit(plain,undefined,undefined,'Undershirt_None');
    elements.push(e('Towel','Towel2_South'),e('LeftKneeBrace','GearKneeBrace_Black'),e('RightKneeBrace','GearKneeBrace_White'));
    const visuals=[visual(elements)];
    run([player(0)],visuals,{usingUnlockedMod:true,usingAceEquipmentMod:ace,cutoffPantsFix:true,cutoffPantsCaps:caps(100),adjustOutfitForCutoff:!ace,cutoffMidLengthPercent:0});
    assert.equal(get(visuals[0],'OuterPants'),CUTOFF_PANTS);
    assert.equal(get(visuals[0],'OuterShirt'),ace?plain:'Gear_JerseyStyle_RolledLow');
    assert.equal(hasNoUndershirt(get(visuals[0],'InnerShirt')),ace);
    assert.equal(get(visuals[0],'Towel'),undefined);
    for(const slot of ['LeftKneeBrace','RightKneeBrace'])assert.equal(get(visuals[0],slot),'GearKneeBrace_None');
  }
});
test("recoloring after Lowest fitting keeps stock Relaxed T Shirt conversions covered",()=>{
  const stock='Undershirt_Untucked';
  for(const ace of [false,true]){
    const visuals=[visual(outfit(undefined,undefined,undefined,stock))];
    run([player(0)],visuals,{usingUnlockedMod:true,usingAceEquipmentMod:ace,lowerRolledJerseyFix:true,
      unlockedRecolorFix:true,unlockedColorTheme:'white',sleeveCompatibilityFix:true});
    assert.equal(get(visuals[0],'OuterShirt'),STANDARD_LOWEST_JERSEYS[1]);
    assert.equal(get(visuals[0],'InnerShirt'),ace?'G_CompressionT_Crew_ShortSleeve_99Club_B_GOL':'G_CompressionT_Crew_ShortSleeve_Basic_WHI');
  }
});
test("cutoff selection uses the undershirt actually planned when outfit adjustment is off",()=>{
  for(const covered of [true,false]){
    const players=[player(0),player(1)].map(row=>({...row,CharacterBodyType:covered?'Thin':'Standard'}));
    const visuals=players.map(()=>visual(outfit(undefined,undefined,undefined,'Undershirt_None')));
    const result=run(players,visuals,{usingUnlockedMod:true,rolledJerseyFix:true,cutoffPantsFix:true,
      cutoffPantsCaps:caps(100),adjustOutfitForCutoff:false,fillFrequencies:{cutoffPants:true},
      undershirtColor:covered?'black':'custom',
      ...(!covered?{undershirtWeights:{large:{none:100,primary:0,secondary:0,white:0,black:0,hoodie:0}}}:{})});
    assert.equal(result.cutoffPantsChanges.length,covered?2:0);
    for(const row of visuals){
      assert.equal(get(row,'OuterShirt'),'Gear_JerseyStyle_RolledLow');
      assert.equal(get(row,'OuterPants'),covered?CUTOFF_PANTS:'GearPants_AboveKnee');
    }
  }
});
test("caps count existing items, protect players, separate cohorts, and select deterministically", () => {
  const entries = Array.from({ length: 200 }, (_, index) => ({ visualsRow: index, position: index % 2 ? "WR" : "CB", cohort: index < 100 ? "fbs" : "fcs", editable: index % 9 !== 0, raw: raw(outfit(index % 10 === 1 ? "Gear_JerseyStyle_RolledLowest_Untucked" : "Gear_JerseyStyle_RolledLow")) }));
  const options = { fillFrequencies:{lowerJersey:true,cutoffPants:true}, lowerRolledJerseyFix: true, lowerJerseyCaps: caps(30), cutoffPantsFix: true, cutoffPantsCaps: caps(10) };
  const a = buildUniformStylePlan(entries, options, mulberry32(201)), b = buildUniformStylePlan(entries, options, mulberry32(201));
  assert.deepEqual([...a.lower], [...b.lower]); assert.deepEqual([...a.pants], [...b.pants]); assert.equal(a.stats.length, 4);
  for (const row of a.stats) { assert.equal(row.total, 50); assert.ok(row.existingLower + row.lowerSelected <= row.lowerTarget); assert.equal(row.cutoffSelected, 5); }
  for (const entry of entries.filter(entry => !entry.editable)) { assert.ok(!a.lower.has(entry.visualsRow)); assert.ok(!a.pants.has(entry.visualsRow)); }
});
test("lowering either jersey style and adding cutoff pants can run together", () => {
  const visuals = [visual(outfit("Gear_Low_TuckedUndershirt")), visual(outfit())];
  const result = run([player(0), player(1)], visuals, { usingUnlockedMod:true, usingAceEquipmentMod:true, cutoffMidLengthPercent:0, lowerRolledJerseyFix: true, cutoffPantsFix: true, cutoffPantsCaps: caps(100) });
  assert.equal(get(visuals[0], "OuterShirt"), "Gear_JerseyStyle_RolledLowest"); assert.equal(get(visuals[0], "OuterPants"), CUTOFF_PANTS);
  assert.equal(get(visuals[1], "OuterShirt"), "Gear_JerseyStyle_RolledLowest_Untucked");
  assert.equal(get(visuals[1], "OuterPants"), CUTOFF_PANTS); assert.equal(result.cutoffPantsChanges.length, 2);
});
test("cutoff defaults fill 10% WR/CB, leave QB untouched, and repeated runs do not add more", () => {
  const positions = ["WR", "CB", "QB"], players = Array.from({ length: 60 }, (_, row) => player(row, positions[Math.floor(row / 20)])), visuals = players.map(() => visual(outfit()));
  const result = run(players, visuals, { cutoffPantsFix: true, fillFrequencies:{cutoffPants:true} });
  assert.equal(result.cutoffPantsChanges.length, 4); assert.equal(visuals.slice(40).filter(row => get(row, "OuterPants") === CUTOFF_PANTS).length, 0);
  assert.equal(run(players, visuals, { cutoffPantsFix: true, fillFrequencies:{cutoffPants:true} }).cutoffPantsChanges.length, 0);
  assert.equal(result.uniformPopulation.find(row => row.group === "WR").cutoffAfter, 2);
});
test("Standard Pants override is off by default and converts all selected below-knee pants", () => {
  const players = [player(0), player(1), player(2), player(3)], initial = [visual(outfit(undefined, "GearPants_Standard")), visual(outfit(undefined, "GearPants_Standard", "UnknownTights")), visual(outfit()), visual(outfit("Gear_JerseyStyle_SleeveTight", "GearPants_Standard", "UnknownTights"))];
  const off = structuredClone(initial); run(players, off, { pantsFix: true, cutoffPantsFix: true, cutoffPantsCaps: caps(100) });
  assert.equal(get(off[0], "OuterPants"), "GearPants_AboveKnee", "Above Knee does not silently opt Standard Pants into cutoff conversion");
  const on = structuredClone(initial), result = run(players, on, { usingUnlockedMod:true, usingAceEquipmentMod:true, cutoffMidLengthPercent:0, pantsFix: true, cutoffPantsFix: true, cutoffPantsCaps: caps(0), replaceStandardWithCutoff: true });
  assert.equal(get(on[0], "OuterPants"), CUTOFF_PANTS); assert.equal(get(on[1], "OuterPants"), CUTOFF_PANTS); assert.equal(get(on[2], "OuterPants"), "GearPants_AboveKnee"); assert.equal(get(on[3], "OuterPants"), CUTOFF_PANTS);
  assert.equal(get(on[1], "InnerPants"), "UnknownTights"); assert.equal(result.uniformPopulation[0].standardReplacements, 3);
});
test("shared visuals, excluded scope, and NIL stay protected from the new passes", () => {
  const players = [player(0), player(1), player(2), player(3)]; players[1].CharacterVisuals = ref(0); Object.assign(players[2],{IsNIL:true,PLYR_ASSETNAME:'SmithJeremiah_8726'});
  const visuals = players.map(() => visual(outfit())), before = structuredClone(visuals);
  run(players, visuals, { lowerRolledJerseyFix: true, cutoffPantsFix: true, cutoffPantsCaps: caps(100), eligiblePlayer: row => row.LastName !== "3" });
  assert.deepEqual(visuals, before);
});
test("shared compatibility keeps copied cutoff pants with any jersey and undershirt", () => {
  for (const elements of [outfit("Gear_JerseyStyle_SleeveTight", CUTOFF_PANTS, undefined, "Gear_Undershirt_Ace_Compression_Primary"), outfit(undefined, CUTOFF_PANTS, undefined, "Undershirt_None")]) {
    const expected = structuredClone(elements);
    assert.deepEqual(enforceEquipmentCompatibility(elements,{usingAceEquipmentMod:true}), []); assert.deepEqual(elements, expected);
  }
  const safe = outfit(undefined, CUTOFF_PANTS, "Tights", "Gear_Undershirt_CompressionTCrewSleeveless"), before = structuredClone(safe); assert.deepEqual(enforceEquipmentCompatibility(safe), []); assert.deepEqual(safe, before);
});
test("optional mod additions can add leg sleeves under cutoff pants", () => {
  const base = EQUIPMENT_ITEMS.find(item => item.slots.includes("InnerPants") && canGenerateItem(item) && !/(?:^|_)None$/i.test(item.itemName)); assert.ok(base);
  assert.equal(generatedItemConflict(outfit(undefined, CUTOFF_PANTS), base, ["InnerPants"], "WR"), null);
});
test("v0.97 labels and existing verified cleats remain readable and brand-scoped; soccer exclusions survive", () => {
  assert.equal(equipmentDisplayName("GearPants_Cutoff"), "Pants Cutoff"); assert.equal(equipmentItem("GearPants_Cutoff").origin, "unlocked");
  assert.equal(equipmentDisplayName("Gear_JerseyStyle_RolledLowest_Untucked"), "Jersey Rolled Lowest Untucked");
  const pool = {items:[...modPoolDefinitions().unlocked.find(category=>category.id==="cleats").items,...modPoolDefinitions().vanilla.find(category=>category.id==="cleats").items]};
  for (const id of ["GearFootwear_shoe_low_NikeVaporEdge_zebra", "GearFootwear_shoe_low_NikeVaporEdgePro3602", "GearFootwear_shoe_low_NikeVaporUntouchablePro_v3"]) assert.ok(pool.items.some(item => item.itemName === id));
  const review = "GearFootwear_shoe_low_Jordan5_99Club2";
  assert.ok(pool.items.some(item => item.itemName === review));
  for(const origin of ['vanilla','unlocked']) assert.ok(!modPoolDefinitions()[origin].find(c=>c.id==='cleats').defaultItems.includes(review));
});
test("new modal settings are compact, conditional, saved through canonical controls, and visible in Review", () => {
  const ui = fs.readFileSync(new URL("../src/renderer/renderer.js", import.meta.url), "utf8"), editor = fs.readFileSync(new URL("../src/renderer/unlocked-uniforms.js", import.meta.url), "utf8");
  assert.match(ui, /fix-unlocked-lower-jersey/); assert.match(ui, /fix-unlocked-cutoff-pants/); assert.match(ui, /uniformCapSummary\("cutoff"\)/);
  assert.match(editor, /condenseConfiguration/); assert.match(editor, /cutoff-replace-standard/); assert.match(editor, /both a chance per eligible player and a maximum population share/);
  assert.doesNotMatch(ui, /Latest version recommended: 0\.96/);
});
