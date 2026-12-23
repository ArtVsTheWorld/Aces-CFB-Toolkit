import TattooFrequency from '../../../../shared/tattooFrequency.cjs';
import { EQUIPMENT_ITEMS, RAW_ACCESSORIES_POOLS, UNLOCKED_POOLS, EQUIPMENT_TRUCK_POOLS, canGenerateItem, equipmentDisplayName, equipmentMenuLabel, equipmentItem, RAW_314, itemBrand } from "../catalog.js";
import fs from "node:fs";
import MapperEditor from "../../../../shared/mapperEditor.cjs";
import PoolMigration from "../../../../shared/equipmentPoolMigration.cjs";
import { MOD_FACE_PAINT_ITEMS, UNLOCKED_DEFAULT_FACE_PAINT_ITEMS, VANILLA_FACE_PAINT_OPTIONS } from "./facepaint.js";
import { isTeamOuterDoubleSleeve } from '../doubleSleeves.js';
import {ACE_162_ITEMS,ACE_171_ITEMS,ACE_171_POOLS,ACE_180_ITEMS,ACE_180_POOLS,ACE_182_HEADBANDS,ACE_190_ITEMS,ACE_190_POOLS,ACE_235_ITEMS,ACE_195_ITEMS,ACE_235_POOLS,ACE_195_POOLS,ACE_LEGACY_HEADBANDS,ACE_LEGACY_JERSEY_FALLBACK,ACE_ULTRA_TIGHT_SLEEVES,ACE_ITEMS,ACE_QA_ITEMS,ACE_QA_LEGACY_NECKLACES,ACE_TATTOOS,usesAceCatalog} from '../aceInventory.js';
import {SPECTER_ITEMS} from '../specterInventory.js';
import {STANDARD_LOWEST_JERSEYS} from './uniformCompatibility.js';
import {cleatCatalog,cleatCatalogItem} from '../cleatCatalog.js';

export const POOL_OWNERSHIP = JSON.parse(fs.readFileSync(new URL("../equipmentPoolOwnership.json", import.meta.url), "utf8"));
const STOCK = POOL_OWNERSHIP.vanillaItems;
export const isVanillaPoolItem = itemName => Object.hasOwn(STOCK, itemName);
const unique = items => [...new Map(items.filter(canGenerateItem).map(item => [item.itemName, item])).values()];
const category = (id, label, items, extra = {}) => ({ id, label, items: unique(items), ...extra });
export const UNLOCKED_SPATS=Object.freeze(EQUIPMENT_ITEMS.filter(item=>/^GearSpats_spatThin_(?:Black|White|TeamColor|SecondaryColor)$/.test(item.itemName)&&canGenerateItem(item)));
export const defaultUnlockedElbowItem=item=>!/^GearBicepBand_|^ElbowGear_(?:elbowBrace|elbowpad)/i.test(item.itemName);
// One allowlisted catalog feeds validation, generation, and the editors. A mod
// manifest alone is never permission to generate an unknown asset or slot.
let cachedDefinitions;
let qaDefinitions;
const elbowSleeve = /^GearArmSleeve_Elbow_armTape_normal_/i;
const freeze=value=>{if(value&&typeof value==='object'&&!Object.isFrozen(value)){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
export function modPoolDefinitions(options) {
  if (usesAceCatalog(options)) {
    if (qaDefinitions) return qaDefinitions;
    const base=modPoolDefinitions();
    const qaItems=group=>ACE_QA_ITEMS.filter(item=>item.category===group).map(item=>equipmentItem(item.itemName));
    const variants=base.ace.map(entry=>{
      if(entry.id==='neckwear')return {...entry,label:'Neck Pad Necklaces',items:qaItems('Neckwear'),
        defaultItems:qaItems('Neckwear').map(item=>item.itemName),legacyItemIds:ACE_QA_LEGACY_NECKLACES};
      if(entry.id==='facepaint')return {...entry,items:[...entry.items,...qaItems('Eye Black / Face Tape')],
        defaultChance:1,defaultItems:['FaceMarks_Ace_castellanos']};
      return entry;
    });
    for(const [id,label,items,defaultChance] of [
      ['qaElbowGear','Team Logo Elbow Bands',qaItems('Elbow Wear'),2],
      ['qaShoulderPads','Low Profile Pads',qaItems('Shoulder Pads'),0]
    ])variants.push(category(id,label,items,{defaultChance,defaultItems:items.map(item=>item.itemName)}));
    for (const [id, label, pattern, defaultChance] of [
      ['shortestSleeves', 'Arm Sleeve Shortest', /^GearArmSleeve_Ace_Shortest_/, 2],
      ['noseTape162', 'AEA Nose Tape', /^FaceMarks_Ace_NoseTape_/, 1],
      ['xenithBackplate', 'Xenith Backplate', /^Backplate_Ace_XenithWhite$/, 1],
      ['lowLogoSocks', 'Low Socks with Logo Sweatbands', /^Gear_Socks_Ace_LowLogoSweatbands/, 1]
    ]) {
      const items = ACE_162_ITEMS.filter(item => pattern.test(item.itemName)).map(item => equipmentItem(item.itemName));
      variants.push(category(id, label, items, { defaultChance, defaultItems: items.map(item => item.itemName) }));
    }
    const headbands = ACE_182_HEADBANDS.map(item => equipmentItem(item.itemName));
    variants.push(category('teamLogoHeadbands', 'Team Logo Headbands', headbands, {
      defaultChance:3, defaultItems:headbands.map(item => item.itemName), legacyItemIds:ACE_LEGACY_HEADBANDS
    }));
    for (const [id, { label, defaultChance }] of Object.entries(ACE_171_POOLS)) {
      const items = ACE_171_ITEMS.filter(item => item.poolCategory === id).map(item => equipmentItem(item.itemName));
      variants.push(category(id, label, items, { defaultChance, defaultItems: items.map(item => item.itemName), requiresPositiveChance: true }));
    }
    for (const [id,label,slot,defaultChance] of [
      ['highRollPads',ACE_180_POOLS.highRollPads,'Shoulderpads',1],
      ['relaxedShortSleeve',ACE_180_POOLS.relaxedShortSleeve,'InnerShirt',0],
      ['whiteFaceMarks',ACE_180_POOLS.whiteFaceMarks,'FacePaint',1]
    ]) {
      const items = ACE_180_ITEMS.filter(item=>item.slots.includes(slot)).map(item=>equipmentItem(item.itemName));
      variants.push(category(id,label,items,{defaultChance,defaultItems:items.map(item=>item.itemName),requiresPositiveChance:true}));
    }
    for (const [id, settings] of Object.entries({...ACE_190_POOLS,...ACE_195_POOLS,...ACE_235_POOLS})) {
      const items = [...ACE_190_ITEMS,...ACE_195_ITEMS,...ACE_235_ITEMS].filter(item=>item.poolCategory===id).map(item=>equipmentItem(item.itemName));
      variants.push(category(id,settings.label,items,{...settings,defaultItems:items.map(item=>item.itemName),requiresPositiveChance:true}));
    }
    const doubleSleeves = ACE_162_ITEMS.filter(item => !item.colorMatchOnly && isTeamOuterDoubleSleeve(item.itemName))
      .map(item => equipmentItem(item.itemName));
    const unlocked = base.unlocked.map(entry => entry.id === 'armSleeves'
      ? { ...entry, items: [...entry.items, ...doubleSleeves], defaultItems: [...entry.defaultItems, ...doubleSleeves.map(item => item.itemName)] }
      : entry);
    return qaDefinitions=freeze({...base,unlocked,ace:variants});
  }
  if(cachedDefinitions)return cachedDefinitions;
  const gloves = EQUIPMENT_ITEMS.filter(item => item.category === "Gloves" && /^GearHand_(?!None)/i.test(item.itemName) && canGenerateItem(item));
  const teamGloveBrands = new Set(gloves.filter(item => /_(?:TeamColor|SecondaryColor)$/i.test(item.itemName)).map(itemBrand));
  const definitions = {
    unlocked: [
      category("undershirts", "Irish Jamo Sleeves", UNLOCKED_POOLS.undershirts, { defaultChance: 0 }),
      category("wristTape", "Taped Wrist with Cross", UNLOCKED_POOLS.wristTape, {defaultChance:3}),
      category("armSleeves", "Arm Sleeves", UNLOCKED_POOLS.armSleeves, {
        defaultItems: UNLOCKED_POOLS.armSleeves.filter(item => !elbowSleeve.test(item.itemName)).map(item => item.itemName)
      }),
      category("elbowGear", "Elbow Gear & Bands", [...UNLOCKED_POOLS.elbowSweatbands, ...UNLOCKED_POOLS.bicepBands, ...UNLOCKED_POOLS.elbowPadsAndBraces, ...UNLOCKED_POOLS.shoulderStabilizers], {defaultItems:[...UNLOCKED_POOLS.elbowSweatbands, ...UNLOCKED_POOLS.elbowPadsAndBraces, ...UNLOCKED_POOLS.shoulderStabilizers].filter(item=>canGenerateItem(item)&&defaultUnlockedElbowItem(item)).map(item=>item.itemName)}),
      category("cleats", "Additional Cleats", EQUIPMENT_ITEMS.filter(item => item.category === "Cleats" && item.itemName.startsWith("Gear"))),
      category("gloves", "Additional Gloves", gloves, { defaultItems: gloves.filter(item => !teamGloveBrands.has(itemBrand(item)) || /_(?:TeamColor|SecondaryColor)$/i.test(item.itemName)).map(item => item.itemName) }),
      category("mouthpieces", "Mouthpieces (OL use Pacifiers or Mouthguards)", [...UNLOCKED_POOLS.unlockedMouthpieces, ...UNLOCKED_POOLS.colorfulHangingMouthpieces], { defaultItems: UNLOCKED_POOLS.unlockedMouthpieces.map(item => item.itemName) }),
      category("neckwear", "Turtlenecks", UNLOCKED_POOLS.neckwear, {defaultChance:2}),
      category("legSleeves", "Leg Base Layers", UNLOCKED_POOLS.legSleeves),
      category("balaclavas", "Balaclavas", UNLOCKED_POOLS.balaclavas, { defaultChance: 5, defaultItems: UNLOCKED_POOLS.balaclavas.filter(item=>/^FaceGear_BalaclavaOverNose(?:_|$)/.test(item.itemName)).map(item=>item.itemName) }),
      category("thighPads", "Thigh Pads", UNLOCKED_POOLS.thighPads),
      category("towels", "Towels", UNLOCKED_POOLS.towels, {defaultChance:1}),
      category("socks", "Sock Styles", UNLOCKED_POOLS.socks),
      category("spats", "Spats — Both Feet", UNLOCKED_SPATS, {defaultChance:5})
    ],
    raw: [category("neckwear", "Turtlenecks", RAW_ACCESSORIES_POOLS.neckwear.filter(i=>i.slots.includes('NeckWear')), {defaultChance:2}), category("necklaces", "Necklaces", RAW_ACCESSORIES_POOLS.neckwear.filter(i=>i.slots.includes('Neckpad'))), category("skullcaps", "Skullcaps", RAW_ACCESSORIES_POOLS.skullcaps), category("backplates", "Backplates — No Flak Jacket", RAW_ACCESSORIES_POOLS.backplates ?? []), category('armSleeves', 'RAW Jamo Sleeves', RAW_ACCESSORIES_POOLS.armSleeves, {defaultChance: 0, defaultItems: []}), category('gloves','Pink Gloves',RAW_ACCESSORIES_POOLS.gloves,{defaultChance:0,defaultItems:[]}), category('towels','Black Towels',RAW_ACCESSORIES_POOLS.towels,{defaultChance:0,defaultItems:[]})],
    specter: [
      category('curry','Curry Mouthpieces (QB)',SPECTER_ITEMS.filter(item=>item.curry).map(item=>equipmentItem(item.itemName)),{defaultChance:0.5,rateStep:0.1}),
      category('helmets','Helmets',SPECTER_ITEMS.filter(item=>!item.manualOnly&&item.category==='Helmet').map(item=>equipmentItem(item.itemName)),{defaultChance:0}),
      category('visors','Visors',SPECTER_ITEMS.filter(item=>!item.manualOnly&&item.category==='Visor').map(item=>equipmentItem(item.itemName)),{defaultChance:0})
    ],
    ace: [
      ...[['undershirts','Undershirts','Undershirt'],['neckwear','Necklaces','Neckwear'],['wristGear','Wrist Gear','Wrist Wear'],
        ['waistGear','Pants Strings','Waist Gear'],['pants','Pants Styles','Pants'],
        ['backplates','Backplates','Back Plate'],['towels','Black Towels','Towel'],['facepaint','Face Paint','Eye Black / Face Tape']]
        .map(([id,label,group])=>category(id,label,ACE_ITEMS.filter(item=>item.category===group).map(item=>equipmentItem(item.itemName)),{
          defaultChance:['pants','towels','facepaint'].includes(id)?0:1,
          ...(id==='facepaint'?{defaultItems:[]}:{})
        })),
      category('jerseys','Rolled Lowest (Legacy AEA)',[equipmentItem(ACE_LEGACY_JERSEY_FALLBACK,{usingUnlockedMod:true})],{
        defaultChance:1,defaultItems:[ACE_LEGACY_JERSEY_FALLBACK],
        legacyItemIds:{[ACE_ULTRA_TIGHT_SLEEVES]:ACE_LEGACY_JERSEY_FALLBACK}
      }),
      {id:'tattoos',label:'Tattoos',items:ACE_TATTOOS,defaultChance:30}
    ],
    eljax: [category("armSleeves", "Team & Brand Arm Sleeves", EQUIPMENT_TRUCK_POOLS.armSleeves), category("visors", "Team & Brand Visors", EQUIPMENT_TRUCK_POOLS.visors),
      category("chinCovers", "Brand Logo Chin Covers", EQUIPMENT_TRUCK_POOLS.chinCovers),
      category("waistPlaycalls", "Waist Playcall Bands — QBs Only", EQUIPMENT_TRUCK_POOLS.waistPlaycalls),
      category("handwarmers", "Standard Logo Handwarmer", EQUIPMENT_TRUCK_POOLS.handwarmers, { defaultChance: 0, defaultItems: [] }),
      category("thighPads", "Jersey Number + Cross Thigh Pads", EQUIPMENT_TRUCK_POOLS.thighPads)]
  };
  const vanilla = [];
  definitions.unlocked = definitions.unlocked.map(entry => {
    const legacyDefaultItems = (entry.id==='towels'?[]:entry.defaultItems ?? entry.items.map(item => item.itemName)).filter(id=>!/^GearWrist_wristbrace_CompressShort_/i.test(id));
    const stockItems = entry.items.filter(item => isVanillaPoolItem(item.itemName)).map(item => {
      const name = STOCK[item.itemName].displayName;
      return {...item, displayName:name, replacedByUnlocked:Boolean(POOL_OWNERSHIP.replacements[item.itemName])};
    });
    if(stockItems.length) vanilla.push({...entry, label: ({cleats:'Cleats',gloves:'Gloves',mouthpieces:'Colored Hanging Mouthpieces',undershirts:'Undershirts'})[entry.id] ?? entry.label, items:stockItems, defaultItems:legacyDefaultItems.filter(id=>isVanillaPoolItem(id))});
    return {...entry, ...(entry.id==='armSleeves'?{defaultChance:2}:{}), items:entry.items.filter(item=>POOL_OWNERSHIP.unlockedItems[item.itemName]).map(item=>({...item,displayName:POOL_OWNERSHIP.unlockedItems[item.itemName].displayName})), defaultItems:(entry.defaultItems??entry.items.map(item=>item.itemName)).filter(id=>POOL_OWNERSHIP.unlockedItems[id]), legacyDefaultItems, previousVanillaDefaultItems:POOL_OWNERSHIP.previousReviewDefaults[entry.id]?.vanilla??[], previousUnlockedDefaultItems:(POOL_OWNERSHIP.previousReviewDefaults[entry.id]?.unlocked??[]).filter(id=>entry.id!=='armSleeves'||!elbowSleeve.test(id))};
  });
  definitions.unlocked.push(category("lowestJerseys", "Lowest Rolled Jerseys",
    STANDARD_LOWEST_JERSEYS.map(asset=>equipmentItem(asset,{usingUnlockedMod:true})), {defaultChance:32}));
  // Retain existing preset IDs, even when a shoe is now manual-only. The
  // active shoe definition and height are checked at the actual roll.
  for (const [pool, usingUnlockedMod] of [[vanilla,false],[definitions.unlocked,true]]) {
    const entry = pool.find(category=>category.id==='cleats');
    const verified = cleatCatalog({usingUnlockedMod}).filter(item=>item.origin===(usingUnlockedMod?'unlocked':'vanilla'));
    const items = new Map(entry.items.map(item=>[item.itemName,item]));
    for (const item of verified) items.set(item.itemName,equipmentItem(item.itemName,{usingUnlockedMod}));
    entry.items = [...items.values()];
    entry.defaultItems = verified.filter(item=>item.automatic).map(item=>item.itemName);
  }
  // Menu-confirmed additions are available for explicit selection. Existing
  // category defaults and old presets keep their previous items and chances.
  for(const [id,label]of Object.entries(POOL_OWNERSHIP.additionalVanillaCategoryLabels??{})){
    const additions=Object.entries(STOCK).filter(([,entry])=>entry.poolCategory===id).map(([name,entry])=>({...equipmentItem(name,{usingUnlockedMod:false}),disabledWithUnlocked:Boolean(entry.disabledWithUnlocked),replacedByRaw:RAW_314.jamoItems.some(item=>item.itemName===name)})).filter(canGenerateItem);
    const existing=vanilla.find(c=>c.id===id);
    if(existing){existing.items=unique([...existing.items,...additions]);existing.label=label;}
    else if(additions.length)vanilla.push(category(id,label,additions,['towels','waistPlaycalls'].includes(id)?{defaultChance:1,defaultItems:additions.map(item=>item.itemName)}:{defaultChance:0,defaultItems:[]}));
  }
  const sleeves=vanilla.find(c=>c.id==='armSleeves'),wrists=vanilla.find(c=>c.id==='wristGear');
  sleeves.defaultItems=[...new Set([...sleeves.defaultItems,...sleeves.items.filter(i=>/^Arm Sleeve (Quarter|Half) |^Arm Tape (Long|Short) /.test(i.displayName)).map(i=>i.itemName)])];
  wrists.defaultChance=10;
  wrists.defaultItems=wrists.items.filter(i=>/^Wrist Taped (Lite|Max|Normal) |^Glove Taped Large |^Wrist Band Normal /.test(i.displayName)).map(i=>i.itemName);
  definitions.vanilla = [...vanilla, {id:'facepaint',label:'Facepaint & Eye Tape',defaultChance:10,items:VANILLA_FACE_PAINT_OPTIONS.map(itemName=>({itemName,displayName:equipmentDisplayName(itemName)}))}];
  return cachedDefinitions=freeze(Object.fromEntries(Object.entries(definitions).map(([origin, categories]) => [origin, [...categories, ...(MOD_FACE_PAINT_ITEMS[origin] ? [{
    id: "facepaint", label: "Facepaint & Eye Tape", defaultChance: 10,
    ...(origin === "unlocked" ? { defaultItems: UNLOCKED_DEFAULT_FACE_PAINT_ITEMS } : {}),
    items: MOD_FACE_PAINT_ITEMS[origin].map(itemName => ({ itemName, displayName: equipmentDisplayName(itemName) }))
  }] : [])].map(entry => ({ ...entry, defaultItems: (entry.defaultItems ?? entry.items.map(item => item.itemName)).filter(id=>!/^GearWrist_wristbrace_CompressShort_/i.test(id)) }))])));
}

export function normalizeModPools(value, defaultPercent = 10, options) {
  if (value !== undefined && (value === null || typeof value !== "object" || Array.isArray(value))) throw new Error("Equipment pool settings must contain named mod pools.");
  const definitions = modPoolDefinitions(options);
  value = PoolMigration.migrate(value, definitions, defaultPercent);
  if(value?._version!==undefined&&value._version!==2)throw Error("Unsupported equipment pool settings version.");
  for (const origin of Object.keys(value ?? {})) if (origin!=="_version"&&!definitions[origin]) throw new Error(`Unknown equipment pool: ${origin}.`);
  return { _version:2, ...Object.fromEntries(Object.entries(definitions).map(([origin, categories]) => {
    const supplied = value?.[origin];
    if (supplied !== undefined && (supplied === null || typeof supplied !== "object" || Array.isArray(supplied))) throw new Error(`Invalid ${origin} pool settings.`);
    for (const id of Object.keys(supplied ?? {})) if (!categories.some(category => category.id === id)) throw new Error(`Unknown ${origin} equipment category: ${id}.`);
    return [origin, Object.fromEntries(categories.map(category => {
      const choice = supplied?.[category.id];
      if (choice !== undefined && (choice === null || typeof choice !== "object" || Array.isArray(choice))) throw new Error(`Invalid ${category.label} settings.`);
      const chance = choice && Object.hasOwn(choice, "chance") ? choice.chance : category.defaultChance ?? defaultPercent;
      const validChance = value => Number.isFinite(value) && value >= 0 && value <= 100 &&
        Number.isInteger(value * (category.rateStep === 0.1 ? 10 : 1));
      if (!validChance(chance)) throw new Error(`${category.label}: use ${category.rateStep === 0.1 ? 'a percentage in tenths' : 'a whole percentage'} from 0 through 100.`);
      const items = choice && Object.hasOwn(choice, "items") ? choice.items : category.defaultItems;
      if(Array.isArray(items)){const message=items.map(MapperEditor.retiredItemMessage).find(Boolean);if(message)throw Error(message);}
      if (!Array.isArray(items) || items.some(id => typeof id !== "string" || !category.items.some(item => item.itemName === id))) throw new Error(`${category.label}: choose only items in this mod's supported pool.`);
      const groups=choice?.rollGroups;
      if(groups!==undefined&&(!Array.isArray(groups)||groups.some(group=>!group||!validChance(group.chance)||!Array.isArray(group.items)||group.items.some(id=>!items.includes(id)))||new Set(groups.flatMap(g=>g.items)).size!==groups.flatMap(g=>g.items).length||items.some(id=>!groups.some(g=>g.items.includes(id)))))throw Error(`${category.label}: invalid saved item chances.`);
      const tattooFrequency = origin === 'ace' && category.id === 'tattoos'
        ? TattooFrequency.normalize(choice?.tattooFrequency, choice?.chance) : null;
      return [category.id, { chance, ...(tattooFrequency ? { tattooFrequency } : {}), items: [...new Set(items)], ...(groups?{rollGroups:groups.map(group=>({chance:group.chance,items:[...group.items]}))}:{}) }];
    }))];
  }))};
}

export function configuredModItems(pool, configuration, category) {
  const selected = configuration?.[category]?.items;
  return selected === undefined ? pool : pool.filter(item => selected.includes(item.itemName));
}
export const modCategoryChance = (configuration, category, fallback) => configuration?.[category]?.chance === undefined ? fallback : configuration[category].chance / 100;
export function modPoolEditorCatalog(context) {
  return Object.fromEntries(Object.entries(modPoolDefinitions(context)).map(([origin, categories]) =>
    [origin,categories.map(category=>({...category,items:category.items.map(item=>{
      const cleat = category.id==='cleats' ? cleatCatalogItem(item.itemName,context) : null;
      return {
        value:item.itemName,label:equipmentMenuLabel(item.itemName,item.displayName,context,origin),
        ...(category.id==='cleats' ? {brand:cleat?.brand,height:cleat?.height,manualOnly:!cleat?.automatic || cleat.origin!==origin, cleatProvider:cleat?.origin} : {}),
        ...(item.replacedByUnlocked?{replacedByUnlocked:true}:{}),
        ...(item.disabledWithUnlocked?{disabledWithUnlocked:true}:{}),
        ...(item.replacedByRaw?{replacedByRaw:true}:{})
      };
    })}))]));
}
