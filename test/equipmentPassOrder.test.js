import test from 'node:test';
import assert from 'node:assert/strict';
import {applyGlobalEquipmentFixes} from '../src/main/tools/equipment/core/globalFixes.js';
import {normalizeEquipmentOptions} from '../src/main/tools/equipment/runner.js';
import {enforceEquipmentCompatibility} from '../src/main/tools/equipment/core/compatibility.js';
import {createAccessoryThemeRecolorer} from '../src/main/tools/equipment/core/secondaryAccessoryTheme.js';
import {quickstartVisorFits,simplifyQuickstartAccessories} from '../src/main/tools/equipmentQuickstart/accessoryStyling.js';
import {SHORT_BLACK_TAPE_JAMO} from '../src/main/tools/equipment/core/armFit.js';
import {RAW_314} from '../src/main/tools/equipment/catalog.js';
const item=(slotType,itemAssetName)=>({slotType,itemAssetName,keep:'metadata'});
const player={FirstName:'Order',LastName:'Test',TeamIndex:1,Position:'WR',BodyType:'Standard',CharacterVisuals:(10).toString(2).padStart(15,'0')+'0'.repeat(17)};
const get=(items,slot)=>items.find(e=>e.slotType===slot)?.itemAssetName;
function run(elements,options){
 const v={isEmpty:false,RawData:JSON.stringify({loadouts:[{loadoutType:'PlayerOnField',loadoutElements:elements}]})};
 const result=applyGlobalEquipmentFixes([player],[v],10,normalizeEquipmentOptions({protectOriginalEaPlayers:false,sleeveCompatibilityFix:true,...options},false));
 return {elements:JSON.parse(v.RawData).loadouts[0].loadoutElements,result};
}
test('compatibility runs after recoloring changes a tape asset to a differently constrained RAW stock alias',()=>{
 const {elements,result}=run([item('LeftArmWear','GearArmSleeve_Quarter_armTape_normal_OffWhite'),item('LeftWristWear','GearWrist_wristTapedNormal_White'),item('LeftElbowWear','ElbowGear_elbowSweatbandFull_White')],{unlockedRecolorFix:true,usingRawAccessoriesMod:true,unlockedColorTheme:'black'});
 assert.equal(get(elements,'LeftArmWear'),'GearArmSleeve_RawJamo_TeamColor');
 assert.equal(get(elements,'LeftWristWear'),'GearWrist_None');
 assert.equal(get(elements,'LeftElbowWear'),'ElbowGear_None');assert.equal(result.sleeveCompatibilityPlayersChanged,1);
 assert.deepEqual(enforceEquipmentCompatibility(elements),[]);
});
test('Patcher keeps black short arm tape stock when RAW is unchecked',()=>{
 const {elements}=run([item('LeftArmWear','GearArmSleeve_Quarter_armTape_normal_OffWhite')],{unlockedRecolorFix:true,usingRawAccessoriesMod:false,unlockedColorTheme:'black'});
 assert.equal(get(elements,'LeftArmWear'),'GearArmSleeve_Quarter_armTape_normal_Black');
 const reroll=run(elements,{unlockedRecolorFix:true,usingRawAccessoriesMod:false,unlockedColorTheme:'primary',tapeColorMode:'distribution',teamTapeColors:{'team 1':{white:100,black:0,primary:0,secondary:0}}});
 assert.equal(get(reroll.elements,'LeftArmWear'),'GearArmSleeve_Quarter_armTape_normal_OffWhite');
});
test('removing a conflicting undershirt preserves sleeves and accessories it no longer conflicts with',()=>{
 const shirt='G_CompressionT_Crew_LongSleeve_NikeHQ_B_GLD',sleeve='GearArmSleeve_Quarter_sleeveLongUnderarmor_normal_White';
 const {elements}=run([item('InnerShirt',shirt),item('LeftArmWear',sleeve),item('LeftWristWear','GearWrist_wristTapedNormal_White'),item('LeftElbowWear','ElbowGear_elbowSweatbandFull_White')],{removeEquipment:true,removeEquipmentItems:[shirt]});
 assert.equal(get(elements,'LeftArmWear'),sleeve);assert.equal(get(elements,'LeftWristWear'),'GearWrist_wristTapedNormal_White');assert.equal(get(elements,'LeftElbowWear'),'ElbowGear_elbowSweatbandFull_White');
 assert.deepEqual(enforceEquipmentCompatibility(elements),[]);
});
test('shirt removal and cutoff conversion both apply without altering the jersey',()=>{
 const shirt='Gear_Undershirt_CompressionTCrewSleeveless_White';
 const {elements}=run([item('OuterPants','GearPants_AboveKnee'),item('OuterShirt','Gear_JerseyStyle_RolledLowest_Untucked'),item('InnerShirt',shirt)],{usingUnlockedMod:true,usingAceEquipmentMod:true,cutoffPantsFix:true,cutoffPantsCaps:{WR:100},removeEquipment:true,removeEquipmentItems:[shirt]});
 assert.equal(get(elements,'OuterPants'),'GearPants_AceCutoff');assert.equal(get(elements,'OuterShirt'),'Gear_JerseyStyle_RolledLowest_Untucked');assert.ok(!elements.some(e=>e.itemAssetName===shirt));assert.deepEqual(enforceEquipmentCompatibility(elements,{usingAceEquipmentMod:true}),[]);
});
test('late Quickstart accents cannot introduce RAW color-dependent sleeve conflicts or remove wrist gear',()=>{
 const loadouts=[{loadoutType:'PlayerOnField',loadoutElements:[item('LeftArmWear',SHORT_BLACK_TAPE_JAMO),item('LeftWristWear','GearWrist_wristTapedNormal_White')]}],before=structuredClone(loadouts);
 const recolor=createAccessoryThemeRecolorer({usingRawAccessoriesMod:true,secondaryAccessoryTheme:{enabled:true,chance:100,groups:['sleeves']}});
 const result=recolor(loadouts,'black','white',{},()=>.99);
 assert.deepEqual(result.theme.groups,{});
 assert.equal(get(loadouts[0].loadoutElements,'LeftWristWear'),get(before[0].loadoutElements,'LeftWristWear'));
});

test('Quickstart skips a new visor when three accessory areas are already occupied',()=>{
 const arms=[item('LeftArmWear','Sleeve'),item('RightArmWear','Sleeve')];
 const outfit=extra=>({loadoutElements:[...arms,item('FacePaint','FaceMarks_EyeTapeLeft'),item('FaceWear','FaceGear_BalaclavaNone'),...extra]});
 assert.equal(quickstartVisorFits([outfit([])]),true);
 assert.equal(quickstartVisorFits([outfit([item('MouthWear','Mouthguard')])]),false);
});

test('Quickstart trims newly stacked accessories while preserving visors, gloves and braces',()=>{
 const base=[item('Visor','GearVisor_visorClear'),item('MouthWear','Mouthguard'),item('RightArmWear','Sleeve'),item('LeftHandWear','Glove'),item('LeftKneeBrace','Brace')];
 const paint=item('FacePaint','FaceMarks_EyeTapeLeft'),towel=item('Towel','Towel_South');
 const raw=items=>JSON.stringify({loadouts:[{loadoutType:'PlayerOnField',loadoutElements:items}]});
 const visuals=[{RawData:raw([...base,paint,towel])},{RawData:raw([...base,paint,towel])}];
 const changes=visuals.map((_,visualsRow)=>({target:{position:'DT'},visualsRow,facePaint:[{origin:'vanilla',asset:paint.itemAssetName}]}));
 simplifyQuickstartAccessories({changes,visuals,seed:15,originalVisuals:new Map([[0,raw([...base,paint])]])});
 const [original,plain]=visuals.map(v=>JSON.parse(v.RawData).loadouts[0].loadoutElements);
 assert.deepEqual(original.slice(0,base.length),base);
 assert.equal(get(original,'Towel'),'Towel_None');
 assert.equal(get(original,'FacePaint'),paint.itemAssetName);
 assert.deepEqual(plain.slice(0,base.length),base);
 assert.equal(get(plain,'FacePaint'),'FaceMarks_None');
 assert.equal(changes[1].facePaint[0].asset,'FaceMarks_None');
});
