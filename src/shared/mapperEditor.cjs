(function(root,factory){const value=factory();if(typeof module==='object'&&module.exports)module.exports=value;else root.MapperEditor=value;})(globalThis,()=>{
  const retiredAceHandwarmers=Object.freeze({
    Handwarmer_Standard_Ace_Secondary:'Standard Handwarmer (Team Secondary)',
    Handwarmer_Standard_Ace_White:'Standard Handwarmer (White)',
    Handwarmer_Standard_Ace_Black:'Standard Handwarmer (Black)',
    Handwarmer_Standard_Logo_Ace_Secondary:'Logo Handwarmer (Team Secondary)',
    Handwarmer_Standard_Logo_Ace_White:'Logo Handwarmer (White)',
    Handwarmer_Standard_Logo_Ace_Black:'Logo Handwarmer (Black)'
  });
  const retiredEquipment=Object.freeze({
    GearArmSleeve_Bands_armTape_normal_OffWhite:Object.freeze({label:'Arm Bands White',message:'Arm Bands White was removed because it is a broken item. Choose another item from the catalog.'}),
    G_CompressionT_Crew_ShortSleeve_BasicJ_JER:Object.freeze({label:'Unlocked White Compression Tee',message:'The old Unlocked White Compression Tee was removed because it is not a valid selectable item in the game. Choose White Compression Tee from CFB 27 Equipment, or Irish Jamo Sleeves White from Unlocked.'}),
    ...Object.fromEntries(Object.entries(retiredAceHandwarmers).map(([asset,label])=>[asset,Object.freeze({
      label,message:label+' was removed from Ace Equipment Additions. Choose another waist item.'
    })]))
  });
  const hiddenEquipmentAssignmentMessage=asset=>asset==='MainMenu_Helmet_Prop' ? 'This helmet is a menu prop. Choose a playable helmet to assign.' : '';
  const isRetiredAceHandwarmer=asset=>Object.hasOwn(retiredAceHandwarmers,asset);
  const retiredItem=value=>retiredEquipment[String(value??'').split(':').pop()];
  const retiredItemMessage=value=>retiredItem(value)?.message??'';
  const retiredItemLabel=value=>retiredItem(value)?'Removed: '+retiredItem(value).label:'';
  function ruleIds(rule){
    return [...(rule.action==='copy'?[]:[rule.sourceId]),...assignments(rule),...conditions(rule).map(item=>item.id),...(rule.pairSides&&rule.action!=='copy'?[rule.sourcePairId]:[])].filter(Boolean);
  }
  function retiredRuleMessage(rule){
    return ruleIds(rule).map(id=>retiredItemMessage(id)||rule.unavailableEquipmentChoices?.[id]).find(value=>typeof value==='string'&&value)??'';
  }
  // The AEA print ends in "_none", just like a native empty-slot asset.
  const nonePlaceholder=asset=>typeof asset==='string'&&/(?:^|_)None$/i.test(asset)&&
    asset.toLowerCase()!=='facemarks_ace_nosetape_fear_none';
  const emptyAsset=(asset,slot)=>!asset||nonePlaceholder(asset)||
    slot==='FaceWear'&&asset==='FaceGear_BalaclavaNone'||
    slot==='WaistWear'&&asset==='waistband_none_v36'||
    /^(Left|Right)LegTattoo$/.test(slot)&&asset==='LegTattoo_TEST';
  const empty=item=>Boolean(item)&&(item.emptySelection===true||!item.categorySelection&&typeof item.asset==='string'&&emptyAsset(item.asset,item.slot));
  const conditions=rule=>[
    ...(rule.wearingItemId?[{id:rule.wearingItemId,matchMode:rule.wearingMatchMode??'asset'}]:[]),
    ...(Array.isArray(rule.wearingConditions)?rule.wearingConditions:[]).filter(item=>item&&typeof item==='object')
  ];
  const assignments=rule=>[rule.replacementId,...(rule.pairSides?[rule.replacementPairId]:[]),
    ...(rule.action==='copy'&&Array.isArray(rule.additionalAssignments)?rule.additionalAssignments:[])];
  const protectedRemovalSlots=Object.freeze(['HeadWear','FaceMask','LeftShoe','RightShoe','LeftShoeOverride','RightShoeOverride','InnerSocks','OuterPants','OuterShirt']);
  const removalAllowed=slot=>!protectedRemovalSlots.includes(slot);
  const removalRestriction='Helmets, facemasks, cleats, socks, pants and jersey styles cannot be removed.';
  const categoryOf=item=>/turtleneck/i.test(item.name)?'Turtlenecks':item.category;
  function ruleItemLabel(item){
    if(item?.asset==='GearNeckpad_Untucked')return item.name+' (Neck Pad)';
    if(item?.asset==='Undershirt_Untucked')return item.name+' (Undershirt)';
    return item?.name;
  }
  const categoryName=category=>'All '+(({Undershirt:'Undershirts',Mouthpiece:'Mouthpieces',Visor:'Visors',Towel:'Towels',Handwarmer:'Handwarmers',Facemask:'Facemasks','Helmet Model':'Helmet Models','Jersey Style':'Jersey Styles','Back Plate':'Back Plates','Chin Cover':'Chin Covers','Flak Jacket':'Flak Jackets','Guardian Cap':'Guardian Caps','Neck Pad':'Neck Pads','Knee Brace':'Knee Braces','Waist Playcall Band':'Waist Playcall Bands',Tattoo:'Tattoos'})[category]??category);
  const categoryCache=new WeakMap();
  function withCategories(items){
    if(categoryCache.has(items))return categoryCache.get(items);
    const sets=new Map(),legacySets=new Map();
    for(const item of items){
      if(item.categorySelection||!item.catalog||item.copyable===false||empty(item))continue;
      for(const old of item.legacyCategories??[]){const key=old.category+'|'+old.slot;if(!legacySets.has(key))legacySets.set(key,{category:old.category,slot:item.slot,idSlot:old.slot,members:[]});legacySets.get(key).members.push(item);}
      if(item.legacy)continue;
      const category=categoryOf(item),key=category+'|'+item.slot;
      if(!sets.has(key))sets.set(key,{category,slot:item.slot,members:[]});
      sets.get(key).members.push(item);
    }
    const result=[...items,...[...sets.values()].map(({category,slot,members})=>({id:'category:'+encodeURIComponent(category)+':'+slot,name:categoryName(category),category,slot,side:/^(Left|Right)/.exec(slot)?.[1]??'Center',catalog:true,categorySelection:true,copyable:true,memberIds:members.map(i=>i.id),memberAssets:[...new Set(members.map(i=>i.asset))]}))];
    for(const {category,slot,idSlot,members}of legacySets.values()){const id='category:'+encodeURIComponent(category)+':'+idSlot;if(!result.some(item=>item.id===id))result.push({id,name:categoryName(category)+' (saved selection)',category,slot,catalog:true,categorySelection:true,legacy:true,copyable:true,memberIds:members.map(i=>i.id),memberAssets:[...new Set(members.map(i=>i.asset))]});}
    categoryCache.set(items,result);categoryCache.set(result,result);return result;
  }
  const sourceNames=Object.freeze({vanilla:'CFB 27 Equipment',unlocked:'Unlocked',raw:'RAW Accessories',eljax:'GameDay Gear',gameday:'GameDay Gear',ace:'Ace Equipment Additions',specter:'Specter’s Helmets & Visors'});
  const sourceIndexes=new WeakMap();
  function sourceLabels(item,items=[]){
    if(!item)return [];
    if(!item.categorySelection)return [sourceNames[item.origin]??'Source not verified'];
    if(!sourceIndexes.has(items))sourceIndexes.set(items,new Map(items.map(i=>[i.id,i])));
    const index=sourceIndexes.get(items);
    return [...new Set((item.memberIds??[]).flatMap(id=>sourceLabels(index.get(id),items)))].sort((a,b)=>Object.values(sourceNames).indexOf(a)-Object.values(sourceNames).indexOf(b));
  }
  function sourceSummary(rule,items){
    items=withCategories(items);const get=id=>items.find(i=>i.id===id),source=get(rule.sourceId),replacement=get(rule.replacementId);
    const selections=rule.action==='copy'?[['Assign from',replacement]]:empty(replacement)?[['Existing',source]]:[['Existing',source],['Replacement',replacement]];
    if(rule.pairSides){if(rule.action!=='copy')selections.push(['Other existing',get(rule.sourcePairId)]);if(!empty(replacement))selections.push(['Other replacement',get(rule.replacementPairId)]);}
    if(rule.action==='copy')for(const id of rule.additionalAssignments??[])selections.push(['Also assign',get(id)]);
    for(const condition of conditions(rule))selections.push([condition.negated?'Only when not wearing':'Only when wearing',get(condition.id)]);
    return selections.filter(([,item])=>item).map(([role,item])=>[role,sourceLabels(item,items).join(' / ')]);
  }
  const sidedSlots=new Set(['ArmWear','ElbowWear','WristWear','HandWear','Shoe','Spat','ThighWear','KneeBrace','CalfWear','ArmTattoo']);
  function pairedSlot(slot){
    const sides=/^(Left|Right)(.+)$/.exec(slot??'');
    return sides&&sidedSlots.has(sides[2]) ? (sides[1]==='Left'?'Right':'Left')+sides[2] : null;
  }
  function pairedItem(item,items){
    if(!item)return null;
    const slot=pairedSlot(item.slot);
    if(!slot)return null;
    const left=item.slot.startsWith('Left');
    const mirror=item.asset?.replace(left?/(^|_)Left(?=[A-Z_]|$)|(^|_)left(?=_|$)/g:/(^|_)Right(?=[A-Z_]|$)|(^|_)right(?=_|$)/g,
      (_match, capitalPrefix, lowerPrefix)=>(capitalPrefix??lowerPrefix)+(left?'Right':'Left'));
    return items.find(other=>other.slot===slot&&!other.legacy&&other.copyable!==false&&
      (item.categorySelection ? other.categorySelection&&other.category===item.category :
        !other.categorySelection&&(other.asset===item.asset||mirror!==item.asset&&other.asset?.toLowerCase()===mirror?.toLowerCase())))??null;
  }
  const removalIndexes=new WeakMap(),removalSets=new WeakMap();
  function removeReplacement(source,items,removableAssets){
    if(!removalIndexes.has(items)){
      const slots=new Map();for(const item of items)if(!item.categorySelection&&item.copyable!==false&&empty(item)){if(!slots.has(item.slot))slots.set(item.slot,[]);slots.get(item.slot).push(item);}
      removalIndexes.set(items,{byId:new Map(items.map(i=>[i.id,i])),slots});
    }
    const {byId,slots}=removalIndexes.get(items);
    if(!removalSets.has(removableAssets))removalSets.set(removableAssets,new Set(removableAssets));
    if(source?.categorySelection){
      const members=source.memberIds.map(id=>byId.get(id));
      const replacements=members.map(item=>removeReplacement(item,items,removableAssets));
      return replacements.length&&replacements.every(Boolean)?replacements[0]:null;
    }
    if(!source||empty(source)||!removalAllowed(source.slot))return null;
    const choices=slots.get(source.slot)??[];
    const preferred={InnerShirt:'Undershirt_None',InnerPants:'BottomBase_None',NeckWear:'NeckWear_None',Neckpad:'GearNeckpad_None',FaceWear:'FaceGear_BalaclavaNone',LeftArmTattoo:'ArmTattoo_None',RightArmTattoo:'ArmTattoo_None',LeftLegTattoo:'LegTattoo_None',RightLegTattoo:'LegTattoo_None'}[source.slot];
    return (removalSets.get(removableAssets).has(source.asset)?choices.find(item=>item.asset===preferred)??choices.find(item=>!item.emptySelection):null)??choices.find(item=>item.emptySelection)??null;
  }
  function actionOf(rule,items,removableAssets=[]){
    if(rule.action==='copy')return 'assign';
    const source=items.find(item=>item.id===rule.sourceId),replacement=items.find(item=>item.id===rule.replacementId);
    return empty(replacement)&&removeReplacement(source,items,removableAssets)?'remove':'replace';
  }
  function withFrequency(original,edited,value,fill){
    const legacy=original.frequency===undefined;
    return legacy&&!edited?{...(original.replacementCap!==undefined?{replacementCap:original.replacementCap}:{}),...(original.fillToFrequency!==undefined?{fillToFrequency:original.fillToFrequency}:{})}:{frequency:value,fillToFrequency:fill};
  }
  function describe(rule,items){
    items=withCategories(items);
    const get=id=>items.find(item=>item.id===id),source=get(rule.sourceId),replacement=get(rule.replacementId);
    const filters=[rule.teams?.length?rule.teams.join(', '):'all teams',rule.positions?.length?rule.positions.join(', '):'',rule.playerRows?.length?`${rule.playerRows.length} selected player${rule.playerRows.length===1?'':'s'}`:''].filter(Boolean).join(' · ');
    const sourceName=(ruleItemLabel(source)??'unavailable item')+(rule.matchMode==='item'&&!source?.categorySelection?' (any color)':''),replacementName=ruleItemLabel(replacement)??'unavailable item';
    const action=rule.action==='copy'?`Assign ${replacement?.categorySelection?'evenly from ':''}${replacementName}`:empty(replacement)?`Remove ${sourceName}`:`Replace ${sourceName} with ${replacement?.categorySelection?'an even mix from ':''}${replacementName}`;
    const added=(rule.action==='copy'&&Array.isArray(rule.additionalAssignments)?rule.additionalAssignments:[]).map(id=>{
      const item=get(id);return item?.categorySelection?'evenly from '+item.name:ruleItemLabel(item)??'unavailable item';
    });
    const operation=action+(rule.qbHand?(rule.qbHand==='dominant'?' on the QB’s dominant side':' on the QB’s non-dominant side'):rule.pairSides?' on both sides':'')+(added.length?' + '+added.join(' + '):'');
    const color=rule.colorMode==='accessory'?', matching accessory colors':rule.preserveColor&&!empty(replacement)?", keeping each player's current color":'';
    const outfitConditions=conditions(rule);
    const hasNegation=outfitConditions.some(item=>item.negated);
    const wearing=outfitConditions.map(({id,matchMode,negated})=>{const item=get(id);return (hasNegation?(negated?'not wearing ':'wearing '):'')+(ruleItemLabel(item)??'unavailable item')+(matchMode==='item'&&!empty(item)&&!item?.categorySelection?' (any color)':'');});
    const condition=wearing.length?'Only when '+(hasNegation?'':'wearing ')+wearing.join(rule.wearingOperator==='any'?' or ':' and '):'';
    const qualifier=!condition?'':rule.wearingConditions?.length||hasNegation?', '+condition[0].toLowerCase()+condition.slice(1):
      `, only ${rule.action==='copy'?'to':empty(replacement)?'from':'for'} players wearing `+wearing.join(rule.wearingOperator==='any'?' or ':' and ');
    return {operation,sentence:operation+color+qualifier+'.',filters,
      condition,frequency:rule.frequency??rule.replacementCap??100};
  }
  return Object.freeze({empty,emptyAsset,nonePlaceholder,conditions,assignments,ruleIds,pairedSlot,pairedItem,removeReplacement,actionOf,withFrequency,describe,categoryOf,categoryName,ruleItemLabel,withCategories,sourceLabels,sourceSummary,retiredEquipment,retiredItemMessage,retiredItemLabel,retiredRuleMessage,hiddenEquipmentAssignmentMessage,isRetiredAceHandwarmer,protectedRemovalSlots,removalAllowed,removalRestriction});
});
