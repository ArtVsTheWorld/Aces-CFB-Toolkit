// Verified menu identities. Neck Wear IDs are used by earlier AEA saves,
// while AEA 1.55 uses Neck Pad for the same chain styles.
const premiumAssets = new Set([
  'GearWrist_Ace_IntegratedGold',
  'GearWrist_Ace_IcedDayDate',
  'GearNeckpad_OriginalDiamondTennis',
  'GearNeckpad_OriginalGoldCuban',
  'GearNeckpad_OriginalIcedCuban',
  'GearNeckpad_Ace_NP_diamondtennis',
  'GearNeckpad_Ace_NP_goldcuban',
  'GearNeckpad_Ace_NP_icedcuban',
  'GearNeckpad_Ace_NP_thickdiamondtennis',
  'GearNeckpad_Ace_NP_thingoldcuban',
  'GearNeckpad_Ace_NP_thinicedcuban',
  'GearNeckpad_Raw_DiamondNecklace'
].map(asset => asset.toLowerCase()));

export function premiumJewelryAllowed(asset, overall) {
  if (Number.isFinite(overall) && overall >= 85) return true;
  return typeof asset !== 'string' || !premiumAssets.has(asset.toLowerCase()) &&
    !/^FaceMarks_Raw(?:DiamondStudEarrings$|EarringsCombo_)/i.test(asset);
}
