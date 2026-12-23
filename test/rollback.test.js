import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {olderInstallers,RollbackService} from '../src/main/services/rollback.js';

const bytes=Buffer.from('mock Windows setup');
function release(version='28.0.0', extra={}) {
  const tag='v'+version.replace(/\.0$/,'');
  const name='Aces-CFB-Toolkit-Setup-'+version+'.exe';
  const asset={name,state:'uploaded',size:bytes.length,
    browser_download_url:'https://github.com/ArtVsTheWorld/Aces-CFB-Toolkit/releases/download/'+tag+'/'+name,
    digest:'sha256:'+createHash('sha256').update(bytes).digest('hex')};
  return {tag_name:tag,draft:false,prerelease:false,assets:[asset],...extra};
}
test('only older stable Toolkit installers with matching tags, names, SHA-256 and official URLs are offered',()=>{
  const asset=release().assets[0];
  for(const change of [{digest:null},{size:0},{browser_download_url:'https://example.org/setup.exe'},
    {name:'patch.exe'},{state:'pending'}]){
    assert.deepEqual(olderInstallers([release(undefined,{assets:[{...asset,...change}]})],'28.1.0'),[]);
  }
  const rows=[release('27.9.1'),release('28.1.0'),release('28.2.0'),release('27.10.0'),
    release('27.2.0',{draft:true}),release('27.3.0',{prerelease:true}),release(),release()];
  assert.deepEqual(olderInstallers(rows,'28.1.0').map(v=>v.version),['28.0.0','27.10.0','27.9.1']);
});

async function fixture(extra={}) {
  const calls=[];
  const service=new RollbackService({directory:await mkdtemp(path.join(tmpdir(),'rollback-test-')),
    currentVersion:'28.1.0',allowInstall:true,busy:()=>false,
    request:async url=>url.endsWith('.exe')?new Response(bytes):Response.json([release()]),
    launch:async file=>{calls.push(path.basename(file));return '';},quit:()=>calls.push('quit'),...extra});
  await service.list();
  return {service,calls};
}
test('rollback requires an explicit second action and blocks restarts while a tool is active',async()=>{
  let busy=true;
  const {service,calls}=await fixture({busy:()=>busy});
  await assert.rejects(service.install('28.0.0'),/Download/);
  await assert.rejects(service.download('../anything'),/Choose/);
  const percent=[];
  await service.download('28.0.0',n=>percent.push(n));
  assert.equal(percent.at(-1),100);
  assert.ok((await service.list()).versions[0].ready);
  await assert.rejects(service.install('28.0.0'),/Wait/);
  assert.deepEqual(calls,[]);
  busy=false;
  await service.install('28.0.0');
  assert.deepEqual(calls,['Aces-CFB-Toolkit-Setup-28.0.0.exe','quit']);
});
test('failed download checks and a changed verified file both prevent setup',async()=>{
  const {service,calls}=await fixture();
  const request=service.request;
  service.request=async()=>new Response(Buffer.alloc(bytes.length));
  await assert.rejects(service.download('28.0.0'),/verification/);
  assert.equal(service.ready.size,0);
  service.request=request;
  await service.download('28.0.0');
  await writeFile(service.ready.get('28.0.0'),Buffer.alloc(bytes.length));
  await assert.rejects(service.install('28.0.0'),/verification/);
  assert.equal(service.ready.size,0);
  assert.deepEqual(calls,[]);
});
test('cancel, portable mode and a failed Windows launch leave the app running',async()=>{
  const {service,calls}=await fixture({allowInstall:false,launch:async()=>'failed'});
  await assert.rejects(service.download('28.0.0',()=>service.cancel()));
  assert.equal(service.ready.size,0);
  await service.download('28.0.0');
  await assert.rejects(service.install('28.0.0'),/separately/);
  service.allowInstall=true;
  await assert.rejects(service.install('28.0.0'),/Windows/);
  assert.equal(service.installing,false);
  assert.deepEqual(calls,[]);
});
