(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.EquipmentCollisions=api;})(globalThis,()=>{
  // Both supplied ItemInfo manifests contain the identical handwarmer
  // resource path. The catalog also has an older capitalization of its ID.
  const records = Object.freeze([{
    asset:'Handwarmer_Standard_Logo', slot:'WaistWear',
    mods:[
      {key:'unlocked', name:'Unlocked', label:'Handwarmer Standard Logo'},
      {key:'eljax', name:'GameDay Gear', label:'Handwarmer Standard Logo'}
    ]
  }]);
  const aceVersion='2.35';
  const dependencyMessage="Ace Equipment Additions requires CFB27 Unlocked 1.01+. Give Equipment Additions higher priority than Unlocked (and Real CFB Player Tattoos if you use it) in the mod manager.";
  const aceHelp=`Includes the full v${aceVersion} catalog. ${dependencyMessage}`;
  const aceQaAsset=value=>typeof value==='string'&&/(?:^|:)\b(?:backplate_ace_nxtrnd|elbowgear_(?:ace_doublebands|aeapro_|aeasupp)_[a-z]+|facegear_ace_brandheadband_[a-z]+|geararmsleeve_ace_teamshooter_[a-z]+|gearspats_aea_[a-z_]+|gear_jerseystyle_ace(?:peekuntucked|roll54)|gear_undershirt_ace_(?:elbow|halfjamo)_[a-z]+|thighpad_ace_splitlogo|ace_compact_pads|geararmSleeve_ace_relaxed_[a-z]+|gearvisor_ace_challengerxl|facemarks_ace_restrepocross|facegear_ace_(?:skullcap|teamcap|bandana)_[a-z]+|gearwrist_glovetapedlarge_(?:teamcolor|secondarycolor)|ace_low_profile_pads|facemarks_ace_castellanos|elbowgear_ace_fulllogo_[a-z]+|gearneckpad_ace_np_[a-z0-9_]+|geararmsleeve_ace_(?:doubleSleeve|shortest)_[a-z_]+|facemarks_ace_nosetape_[a-z0-9_]+|backplate_ace_xenithwhite|gear_socks_ace_lowlogosweatbands(?:_[a-z]+)?|(?:guardiancap|facegear)_ace_teamlogoheadband_[a-z]+|calfgear_ace_thinband_white|gearkneebrace_ace_thincalfband_[a-z]+|gearlegbase_ace_calfsleeves_[a-z]+|gearwrist_ace_wristbanddetached_[a-z]+|gear_socks_ace_veryhighscrunched|waist_ace_longpantsstrings)$/i.test(value);
  const specterVersion='1.14.2';
  const specterHelp=`Verified with Specter’s Helmets & Visors v${specterVersion}. Some styles are still being checked in-game.`;
  function validateAce(ace,unlocked){
    if(ace!==undefined&&typeof ace!=='boolean')throw Error('Choose Ace Equipment Additions using its checkbox.');
    if(ace&&unlocked!==true)throw Error(dependencyMessage);
    return ace===true;
  }
  const warnings = mods => [...records.filter(record=>record.mods.every(mod=>mods[mod.key])).map(record=>
    record.mods.map(mod=>`${mod.name} — ${mod.label}`).join(' and ') +
    ' use the same waist gear asset. Which version appears in-game depends on mod load order.'
  ),...(mods.ace&&mods.unlocked?[
    ...(mods.raw?['Ace and RAW Accessories 3.2.1 share the player equipment catalog, arm resource table, and leg loader. MMC priority or merging can change which items appear.']:[]),
    ...(mods.eljax||mods.gameday?['Ace and GameDay Gear 2.0 share the player equipment catalog, preview library, and arm and leg resources. MMC priority or merging can change which items appear.']:[])
  ]:[]),...(mods.specter?[
    ...(mods.unlocked?['Specter and Unlocked share the helmet loader and Oakley Clear Mirror resource. MMC priority or merging can change which options appear in-game.']:[]),
    ...(mods.ace?['Specter and Ace share equipment catalog and shader resources. Check which choices appear in-game with your MMC setup.']:[])
  ]:[])];
  return {records,warnings,aceVersion,aceHelp,aceQaAsset,dependencyMessage,validateAce,specterVersion,specterHelp};
});
