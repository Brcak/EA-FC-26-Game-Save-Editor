'use strict';
const {createHash,randomUUID}=require('node:crypto');
const {createWriteStream}=require('node:fs');
const {mkdir,rm,stat,copyFile}=require('node:fs/promises');
const {constants}=require('node:fs');
const {Readable,Transform}=require('node:stream');
const {pipeline}=require('node:stream/promises');
const path=require('node:path');
const REPO='Brcak/EA-FC-26-Game-Save-Editor';
const API='https://api.github.com/repos/'+REPO+'/releases?per_page=100';
const names=['FC26SaveEditor-Setup.exe','FC26SaveEditor-Portable.exe'];
function parts(v){if(typeof v!=='string'||!/^\d+\.\d+\.\d+$/.test(v))return null;const p=v.split('.').map(Number);return p.every(Number.isSafeInteger)?p:null;}
function compare(a,b){const x=parts(a),y=parts(b);if(!x||!y)throw Error('Invalid version');for(let i=0;i<3;i++)if(x[i]!==y[i])return Math.sign(x[i]-y[i]);return 0;}
function assetUrl(tag,name){if(!/^preview-\d+-\d+$/.test(tag)||![...names,'update-manifest.json'].includes(name))throw Error('Unexpected release asset');return 'https://github.com/'+REPO+'/releases/download/'+tag+'/'+name;}
function selectRelease(releases,current){
 if(!Array.isArray(releases)||!parts(current))throw Error('Invalid release response');
 return releases.flatMap(r=>{
  const version=/^Version: (\d+\.\d+\.\d+)\s*$/m.exec(r.body||'')?.[1];
  if(r.draft||!version||!parts(version)||!/^preview-\d+-\d+$/.test(r.tag_name||'')||compare(version,current)<=0||!Array.isArray(r.assets))return [];
  if(![...names,'update-manifest.json'].every(name=>r.assets.some(a=>a.name===name&&a.state==='uploaded'&&a.browser_download_url===assetUrl(r.tag_name,name))))return [];
  return [{tag:r.tag_name,version,id:Number(r.id)||0}];
 }).sort((a,b)=>compare(b.version,a.version)||b.id-a.id)[0]||null;
}
async function request(url,ms=30000){const r=await fetch(url,{headers:{'User-Agent':'FC26SaveEditor','Accept':'application/json'},signal:AbortSignal.timeout(ms),redirect:'follow'});if(!r.ok)throw Error('GitHub request failed (HTTP '+r.status+')');return r;}
async function check(current){const r=await request(API);return selectRelease(await r.json(),current);}
function validateManifest(m,version,name){
 if(m?.version!==version||!names.includes(name))throw Error('Release manifest version mismatch');
 const a=m.files?.[name];if(!a||!/^([a-f0-9]{64})$/i.test(a.sha256)||!Number.isSafeInteger(a.size)||a.size<100000||a.size>1024*1024*1024)throw Error('Invalid update manifest');return a;
}
async function download(release,name,dir,onProgress=()=>{}){
 const manifest=await (await request(assetUrl(release.tag,'update-manifest.json'))).json();
 const expected=validateManifest(manifest,release.version,name);
 const folder=path.join(dir,'fc26-update-'+randomUUID());await mkdir(folder,{recursive:true});const file=path.join(folder,name);
 try{
 const response=await request(assetUrl(release.tag,name),15*60*1000);
 if(!response.body)throw Error('Empty download');
 let size=0,last=-1;const hash=createHash('sha256');
 const meter=new Transform({transform(chunk,enc,cb){size+=chunk.length;if(size>expected.size)return cb(Error('Download exceeds expected size'));hash.update(chunk);const p=Math.floor(size*100/expected.size);if(p!==last){last=p;onProgress(p);}cb(null,chunk);}});
 await pipeline(Readable.fromWeb(response.body),meter,createWriteStream(file,{flags:'wx'}));
 if(size!==expected.size||hash.digest('hex')!==expected.sha256.toLowerCase())throw Error('Update checksum mismatch');
 return {file,folder};
 }catch(e){await rm(folder,{recursive:true,force:true});throw e;}
}
module.exports={compare,selectRelease,assetUrl,validateManifest,check,download};
