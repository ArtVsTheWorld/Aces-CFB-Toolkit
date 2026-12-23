const helmets = [
  ['GearHelmet_AxiomShoc', 'Riddell Axiom Shoc Visor', 'GearHelmet_Axiom'],
  ['GearHelmet_Speed_Flex_Oakley', 'Riddell SpeedFlex Oakley Visor', 'GearHelmet_Speed_Flex'],
  ['GearHelmet_SchuttF7tilt', 'Schutt F7 Tilt', 'GearHelmet_SchuttF7', true],
  ['GearHelmet_SchuttF7Protilt', 'Schutt F7 Pro Tilt', 'GearHelmet_SchuttF7Pro'],
  ['GearHelmet_SchuttF7ProtiltShoc', 'F7 Pro Tilt Shoc Visor', 'GearHelmet_SchuttF7Pro']
];
const visors = [
  ['GearVisor_visormirror', 'Clear Mirror'],
  ['GearVisor_visoricemirror', 'Ice Mirror', true],
  ['GearVisor_visorSpectrum', 'Spectrum Mirror'],
  ['GearVisor_visorEnhancedClearReflective', 'Enhanced Clear Reflective'],
  ['GearVisor_visorOakley_mirror', 'Oakley Clear Mirror'],
  ['GearVisor_visorOakley_icemirror', 'Oakley Ice Mirror', true],
  ['GearVisor_visorOakley_Spectrum', 'Oakley Spectrum Mirror'],
  ['GearVisor_visorOakley_enhancedclearreflective', 'Oakley Enhanced Clear Reflective']
];
const chinGear = [
  ['GearMouthpiece_ChinSleeve_TeamColor', 'Chin Sleeve Primary'],
  ['GearMouthpiece_ChinSleeve_SecondaryColor', 'Chin Sleeve Secondary'],
  ['GearMouthpiece_ChinSleeve_None', 'No Sleeve'],
  ['GearMouthpiece_PacifierDualVent2_TeamColor', 'Brian Branch Mouthpiece']
];
const item = (itemName, displayName, category, slot, pending, baseHelmet) => Object.freeze({
  itemName, displayName, category, origin:'specter', slots:slot?[slot]:[], tags:[],
  ...(pending?{specterPending:true,displayOnly:true}:{}), ...(baseHelmet?{baseHelmet}:{})
});
export const SPECTER_ITEMS = Object.freeze([
  ...[
  {
    "itemName": "GearHelmet_Speed_Flex_Shoc",
    "displayName": "Riddell SpeedFlex Shoc Visor",
    "itemId": 56434001,
    "slots": [
      "HeadWear"
    ],
    "origin": "specter",
    "category": "Helmet",
    "tags": [],
    "manualOnly": true,
    "baseHelmet": "GearHelmet_Speed_Flex"
  },
  {
    "itemName": "GearMouthpiece_SpecterCurry_Black",
    "displayName": "Curry Mouthpiece Black",
    "itemId": 56434023,
    "slots": [
      "MouthWear"
    ],
    "origin": "specter",
    "category": "Mouthpiece",
    "tags": [],
    "curry": true
  },
  {
    "itemName": "GearMouthpiece_SpecterCurry_Clear",
    "displayName": "Curry Mouthpiece Clear",
    "itemId": 56434028,
    "slots": [
      "MouthWear"
    ],
    "origin": "specter",
    "category": "Mouthpiece",
    "tags": [],
    "curry": true
  },
  {
    "itemName": "GearMouthpiece_SpecterCurry_LightBlue",
    "displayName": "Curry Mouthpiece Light Blue",
    "itemId": 56434025,
    "slots": [
      "MouthWear"
    ],
    "origin": "specter",
    "category": "Mouthpiece",
    "tags": [],
    "curry": true
  },
  {
    "itemName": "GearMouthpiece_SpecterCurry_Lime",
    "displayName": "Curry Mouthpiece Lime",
    "itemId": 56434026,
    "slots": [
      "MouthWear"
    ],
    "origin": "specter",
    "category": "Mouthpiece",
    "tags": [],
    "curry": true
  },
  {
    "itemName": "GearMouthpiece_SpecterCurry_Pink",
    "displayName": "Curry Mouthpiece Pink",
    "itemId": 56434024,
    "slots": [
      "MouthWear"
    ],
    "origin": "specter",
    "category": "Mouthpiece",
    "tags": [],
    "curry": true
  },
  {
    "itemName": "GearMouthpiece_SpecterCurry_SecondaryColor",
    "displayName": "Curry Mouthpiece Secondary Color",
    "itemId": 56434022,
    "slots": [
      "MouthWear"
    ],
    "origin": "specter",
    "category": "Mouthpiece",
    "tags": [],
    "curry": true
  },
  {
    "itemName": "GearMouthpiece_SpecterCurry_TeamColor",
    "displayName": "Curry Mouthpiece Team Color",
    "itemId": 56434021,
    "slots": [
      "MouthWear"
    ],
    "origin": "specter",
    "category": "Mouthpiece",
    "tags": [],
    "curry": true
  },
  {
    "itemName": "GearMouthpiece_SpecterCurry_TieDye",
    "displayName": "Curry Mouthpiece Tie Dye",
    "itemId": 56434027,
    "slots": [
      "MouthWear"
    ],
    "origin": "specter",
    "category": "Mouthpiece",
    "tags": [],
    "curry": true
  },
  {
    "itemName": "GearMouthpiece_SpecterCurry_White",
    "displayName": "Curry Mouthpiece White",
    "itemId": 56434020,
    "slots": [
      "MouthWear"
    ],
    "origin": "specter",
    "category": "Mouthpiece",
    "tags": [],
    "curry": true
  },
  {
    "itemName": "gearvisor_visoroakley_strongmirror",
    "displayName": "Oakley Clear Mirror Strong",
    "itemId": 56434031,
    "slots": [
      "Visor"
    ],
    "origin": "specter",
    "category": "Visor",
    "tags": [],
    "manualOnly": true
  },
  {
    "itemName": "gearvisor_visorstrongmirror",
    "displayName": "Clear Mirror Strong",
    "itemId": 56434030,
    "slots": [
      "Visor"
    ],
    "origin": "specter",
    "category": "Visor",
    "tags": [],
    "manualOnly": true
  }
].map(Object.freeze),
  ...helmets.map(([asset,name,base,pending])=>item(asset,name,'Helmet','HeadWear',pending,base)),
  ...visors.map(([asset,name,pending])=>item(asset,name,'Visor','Visor',pending)),
  ...chinGear.map(([asset,name])=>item(asset,name,'Mouthpiece',null,true))
]);
const byAsset = new Map(SPECTER_ITEMS.map(entry=>[entry.itemName,entry]));
export const specterItem = asset => byAsset.get(asset);
export const specterBaseHelmet = asset => specterItem(asset)?.baseHelmet ?? asset;
