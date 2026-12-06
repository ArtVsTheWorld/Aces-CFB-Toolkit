const fs=require('node:fs'),path=require('node:path');
module.exports=async(window,root)=>{
 await window.webContents.executeJavaScript(`(async()=>{
  const check=(ok,message)=>{if(!ok)throw Error(message)},wait=async f=>{for(let i=0;i<1200;i++){if(f())return;await new Promise(r=>setTimeout(r,25));}throw Error('Promotion UI timeout');};
  const mountedRules=async mode=>{
    await wait(()=>document.querySelector('.run-error')||document.querySelector(
      '.ui-config-review:has(#jersey-custom-open):has(#jersey-promotions)'));
    const error=document.querySelector('.run-error strong');
    check(!error,mode+' failed to mount: '+error?.textContent);
    const rules=document.querySelector('.ui-config-review:has(#jersey-custom-open)');
    rules.querySelector('summary').click();
    check(rules.open&&rules.querySelector('#jersey-promotions').getClientRects().length,
      mode+' rules are visible after expanding');
    return rules;
  };
  await wait(()=>state.bootstrap);navigate('jersey-renumber');
  const standard=await mountedRules('Standard');
  const master=standard.querySelector('#jersey-promotions');
  const fill=standard.querySelector('#jersey-fill-low');
  const originalMaster=master.checked;
  if(!master.checked)master.click();
  check(fill.checked&&!fill.disabled,'Standard initially fills low numbers with promotions on');
  fill.click();
  master.click();
  check(fill.disabled&&!fill.checked,'Disabling promotions disables the low-number switch');
  master.click();
  check(!fill.disabled&&!fill.checked,'Enabling promotions retains the explicit low-number choice');
  fill.click();
  if(!originalMaster)master.click();
  document.querySelector('input[name=jersey-mode][value=no-duplicates]').click();
  const unique=await mountedRules('No Duplicates');
  check(!unique.querySelector('#jersey-fill-low'),'No Duplicates has no low-number fill switch');
  document.querySelector('input[name=jersey-mode][value=standard]').click();
  await mountedRules('Standard after mode switch');
  const open=()=>{document.getElementById('jersey-custom-open').click();const d=document.querySelector('dialog[open]');d.querySelector('[data-jersey-page-tab=promotions]').click();return d;};
  let d=open(),wr=d.querySelector('#jersey-promotion-WR');const original=Number(wr.value);check(original>0,'Existing WR default');wr.value='0';wr.dispatchEvent(new Event('input',{bubbles:true}));d.querySelector('[data-config-cancel]').click();check(!jerseyOptions('jersey-renumber').promotionChances?.WR,'Cancel leaves no override');
  d=open();wr=d.querySelector('#jersey-promotion-WR');wr.value='0';wr.dispatchEvent(new Event('input',{bubbles:true}));d.querySelector('[data-config-save]').click();check(jerseyOptions('jersey-renumber').promotionChances.WR===0,'Save keeps zero override');navigate('home');navigate('jersey-renumber');await wait(()=>document.getElementById('jersey-custom-open'));d=open();check(d.querySelector('#jersey-promotion-WR').value==='0','Override survives navigation');d.querySelector('[data-config-reset]').click();check(Number(d.querySelector('#jersey-promotion-WR').value)===original,'Reset restores existing default');d.querySelector('[data-config-cancel]').click();check(jerseyOptions('jersey-renumber').promotionChances.WR===0,'Cancel Reset retains saved zero');window.openPromotionTest=open;
 })()`);
 const dir=path.join(root,'outputs/v246-jersey-promotion-ui');fs.mkdirSync(dir,{recursive:true});for(const theme of ['light','dark']){await window.webContents.executeJavaScript(`document.documentElement.dataset.theme='${theme}';applyAccentColor({...state.bootstrap.settings,theme:'${theme}'});openPromotionTest();void 0`);await new Promise(r=>setTimeout(r,180));fs.writeFileSync(path.join(dir,theme+'.png'),(await window.webContents.capturePage()).toPNG());await window.webContents.executeJavaScript('closeConfigurationDialogs();void 0');}
 await new Promise(r=>setTimeout(r,120));console.log('PASS both numbering modes mount, Standard low-number toggle, promotion Save/Cancel/Reset/navigation, light/dark UI');
};
