import path from 'node:path';
import {createHash} from 'node:crypto';
import {createReadStream, createWriteStream} from 'node:fs';
import {mkdir, mkdtemp, rename, lstat} from 'node:fs/promises';
import {pipeline} from 'node:stream/promises';

const repo = 'ArtVsTheWorld/Aces-CFB-Toolkit';
const releases = 'https://api.github.com/repos/' + repo + '/releases?per_page=100';
const normal = value => /^\d+\.\d+(?:\.\d+)?$/.test(value)
  ? value.split('.').concat('0').slice(0,3).join('.') : null;
function compare(a,b) {
  const left=a.split('.'), right=b.split('.');
  return left[0]-right[0] || left[1]-right[1] || left[2]-right[2];
}

// The renderer supplies only a version. Never take paths, digests or URLs from it.
export function olderInstallers(rows, currentVersion) {
  const current=normal(currentVersion);
  if (!current || !Array.isArray(rows)) return [];
  const found = new Map();
  for (const release of rows) {
    const tag=release?.tag_name;
    if (release?.draft !== false || release?.prerelease !== false || !/^v\d+\.\d+(\.\d+)?$/.test(tag)) continue;
    const version=normal(tag.slice(1));
    if (!version || compare(version,current)>=0 || found.has(version)) continue;
    const name='Aces-CFB-Toolkit-Setup-'+version+'.exe';
    const url='https://github.com/'+repo+'/releases/download/'+tag+'/'+name;
    const asset=release.assets?.find(file=>file.name===name && file.browser_download_url===url &&
      file.state==='uploaded' && /^sha256:[a-f0-9]{64}$/.test(file.digest) &&
      Number.isSafeInteger(file.size) && file.size>0 && file.size<=512*1024*1024);
    if (asset) found.set(version,{version, name, url, size:asset.size, hash:asset.digest.slice(7),
      date:String(release.published_at??'').slice(0,10)});
  }
  return [...found.values()].sort((a,b)=>compare(b.version,a.version));
}

const mismatch='Installer verification failed. Download it again before continuing.';
async function verify(file, release) {
  const stat=await lstat(file);
  if (!stat.isFile() || stat.size!==release.size) throw Error(mismatch);
  const digest=createHash('sha256');
  for await (const bytes of createReadStream(file)) digest.update(bytes);
  if (digest.digest('hex')!==release.hash) throw Error(mismatch);
}

export class RollbackService {
  constructor({currentVersion, directory, allowInstall, busy, launch, quit, request=fetch}) {
    Object.assign(this,{currentVersion,directory,allowInstall,busy,launch,quit,request});
    this.choices=[];
    this.ready=new Map();
    this.installing=false;
  }

  async list() {
    if (!this.choices.length) {
      try {
        const response=await this.request(releases,{signal:AbortSignal.timeout(15000),headers:{Accept:'application/vnd.github+json','User-Agent':'Aces-CFB-Toolkit'}});
        if (!response.ok) throw Error();
        this.choices=olderInstallers(await response.json(),this.currentVersion);
      } catch { throw Error('Could not load releases from GitHub. Check your connection or try again later.'); }
    }
    return {allowInstall:this.allowInstall, currentVersion:this.currentVersion,
      versions:this.choices.map(({version,date,size})=>({version,date,size,ready:this.ready.has(version)}))};
  }

  async download(version, progress) {
    const release=this.choices.find(entry=>entry.version===version);
    if (!release) throw Error('Choose an available previous release.');
    if (this.transfer || this.installing) throw Error('A rollback is already in progress.');
    this.transfer=new AbortController();
    const signal=AbortSignal.any([this.transfer.signal,AbortSignal.timeout(600000)]);
    try {
      const response=await this.request(release.url,{signal});
      if (!response.ok || !response.body) throw Error('Could not download the installer from GitHub. Try again later.');
      await mkdir(this.directory,{recursive:true});
      const target=path.join(await mkdtemp(path.join(this.directory,'Toolkit-')),release.name);
      const partial=target+'.part';
      let bytes=0,last=-1;
      await pipeline(response.body,async function* (stream) {
        for await (const chunk of stream) {
          bytes+=chunk.length;
          if (bytes>release.size) throw Error(mismatch);
          const percent=Math.floor(100*bytes/release.size);
          if (percent!==last) progress?.(last=percent);
          yield chunk;
        }
      },createWriteStream(partial,{flags:'wx'}),{signal});
      await verify(partial,release);
      signal.throwIfAborted();
      await rename(partial,target);
      this.ready.set(version,target);
      return true;
    } finally { this.transfer=null; }
  }

  cancel() { this.transfer?.abort(); }

  async install(version) {
    const release=this.choices.find(entry=>entry.version===version);
    const target=this.ready.get(version);
    if (!this.allowInstall) throw Error('Run the downloaded Windows installer separately.');
    if (!release || !target) throw Error('Download and verify the installer first.');
    if (this.installing || this.transfer || this.busy()) throw Error('Wait for the current operation to finish before rolling back.');
    this.installing=true;
    try {
      try { await verify(target,release); }
      catch { this.ready.delete(version); throw Error(mismatch); }
      if (this.busy()) throw Error('Wait for the current operation to finish before rolling back.');
      const problem=await this.launch(target);
      if (problem) throw Error('Windows could not start the installer. The Toolkit is still open.');
      this.quit();
    } catch (error) { this.installing=false; throw error; }
  }
}
