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
  const aceVersion='1.45';
  const dependencyMessage="Ace’s Equipment Additions requires CFB27 Unlocked 0.99+. Give Equipment Additions higher priority than Unlocked (and Real CFB Player Tattoos if you use it) in MMC.";
  const aceHelp=`Supports Ace’s Equipment Additions v${aceVersion}. ${dependencyMessage}`;
  const specterHelp='Supports Specter’s Helmets & Visors v1.13.4. Select this if you installed the mod. Some choices are still being checked in-game.';
  function validateAce(ace,unlocked){
    if(ace!==undefined&&typeof ace!=='boolean')throw Error('Choose Ace’s Equipment Additions using its checkbox.');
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
  return {records,warnings,aceVersion,aceHelp,dependencyMessage,validateAce,specterHelp};
});
