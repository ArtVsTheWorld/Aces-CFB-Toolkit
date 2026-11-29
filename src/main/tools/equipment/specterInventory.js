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
  ...helmets.map(([asset,name,base,pending])=>item(asset,name,'Helmet','HeadWear',pending,base)),
  ...visors.map(([asset,name,pending])=>item(asset,name,'Visor','Visor',pending)),
  ...chinGear.map(([asset,name])=>item(asset,name,'Mouthpiece',null,true))
]);
const byAsset = new Map(SPECTER_ITEMS.map(entry=>[entry.itemName,entry]));
export const specterItem = asset => byAsset.get(asset);
export const specterBaseHelmet = asset => specterItem(asset)?.baseHelmet ?? asset;
