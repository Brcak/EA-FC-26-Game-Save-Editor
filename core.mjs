import { readEaFile, writeEaFile } from 'eafc-db-kit';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, mkdir, rm, realpath, stat } from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';

export async function digest(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}
export function editable(key, value) {
  return /^(number|string|boolean)$/.test(typeof value) &&
    !/(id$|^id|guid|hash|crc|checksum|offset|index|^isvalid)/i.test(key);
}
export function convert(key, old, raw) {
  if (!editable(key, old)) throw Error('Protected field: '+key);
  if (typeof old === 'number') {
    if (String(raw).trim() === '') throw Error(key+' is empty');
    const n=Number(raw);
    if (!Number.isSafeInteger(n)) throw Error(key+' must be a safe integer');
    if (/^(overallrating|potential|acceleration|sprintspeed|finishing|stamina|strength|agility|balance|reactions|ballcontrol|dribbling|shotpower|shortpassing|longpassing|vision|crossing|positioning|interceptions|standingtackle|slidingtackle|headingaccuracy|longshots|volleys|curve|freekickaccuracy|penalties|composure|gkdiving|gkhandling|gkkicking|gkpositioning|gkreflexes)$/.test(key.toLowerCase()) && (n<1 || n>99)) throw Error(key+' must be 1–99');
    if (/^(skillmoves|weakfootabilitytypecode)$/i.test(key) && (n<1 || n>5)) throw Error(key+' must be 1–5');
    return n;
  }
  if(typeof old==='boolean') {
    if(raw !== 'true' && raw !== 'false') throw Error('Use true or false');
    return raw==='true';
  }
  if (String(raw).length>1024) throw Error('Text too long');
  return String(raw);
}
export class Session {
  constructor(){this.source=null;this.hash=null;this.tables=[];this.changes=new Map();}
  async open(file) {
    this.source=await realpath(file);
    const s=await stat(this.source);
    if(!s.isFile()||s.size>512*1024*1024) throw Error('Select a local save under 512 MB.');
    this.hash=await digest(this.source);this.tables=[];this.changes.clear();
    const result=await this.load('players');
    if(!result.length) throw Error('No mapped player table found. Unsupported or encrypted save.');
    return result;
  }
  async load(name) {
    if(!this.source) throw Error('Open a save first');
    if(!/^[a-zA-Z0-9_]{1,100}$/.test(name)) throw Error('Invalid table name');
    if(await digest(this.source)!==this.hash) throw Error('Source changed; reopen it');
    const data=await readEaFile(this.source,{version:'FC 26',tables:[name]});
    this.tables=data.databases.flatMap((d,di)=>d.tables.map((t,ti)=>({di,ti,name:t.name,records:t.records})));
    return this.tables.map((t,i)=>({i,name:t.name,db:t.di,count:t.records.length}));
  }
  key(t,row,field){return JSON.stringify([t.di,t.name,row,field]);}
  row(table,row) {
    const t=this.tables[table],r=t?.records[row];if(!r)throw Error('Invalid row');
    return Object.fromEntries(Object.entries(r).map(([k,v])=>[k,{value:this.changes.get(this.key(t,row,k))?.value??v,editable:editable(k,v)}]));
  }
  page(table,query='',offset=0) {
    const t=this.tables[table];if(!t)throw Error('Select a table');
    const q=String(query).toLowerCase().trim();let total=0;const rows=[];
    for(let i=0;i<t.records.length;i++){
      const r=t.records[i];if(q&&!Object.values(r).some(v=>String(v).toLowerCase().includes(q)))continue;
      if(total>=offset&&rows.length<100){
        const fields=Object.keys(r);const preferred=['playerid','teamid','firstname','lastname','commonname','teamname','overallrating','potential','wage','value','transferbudget'];
        const keys=[...new Set([...preferred.filter(k=>fields.includes(k)),...fields])].slice(0,8);
        rows.push({i,summary:keys.map(k=>k+': '+String(this.changes.get(this.key(t,i,k))?.value??r[k])).join(' | ')});
      }total++;
    }return {rows,total};
  }
  stage(table,row,values){
    const t=this.tables[table],r=t?.records[row];if(!r)throw Error('Invalid row');
    const pending=[];
    for(const [field,raw] of Object.entries(values)){
      if(!Object.hasOwn(r,field))throw Error('Unknown field');
      const value=convert(field,r[field],raw);pending.push([this.key(t,row,field),{db:t.di,table:t.name,row,field,value,old:r[field]}]);
    }
    for(const [key,c] of pending){if(c.value===c.old)this.changes.delete(key);else this.changes.set(key,c);}
    return this.changes.size;
  }
  async save(output,backupDir){
    if(!this.source||!this.changes.size)throw Error('No staged changes');
    if(path.resolve(output).toLowerCase()===path.resolve(this.source).toLowerCase())throw Error('Choose a new filename');
    if(await digest(this.source)!==this.hash)throw Error('Source changed; reopen it');
    const changes=[...this.changes.values()];
    const names=[...new Set(changes.map(c=>c.table))];
    const data=await readEaFile(this.source,{version:'FC 26',tables:names});
    for(const c of changes){
      const r=data.databases[c.db]?.tables.find(t=>t.name===c.table)?.records[c.row];
      if(!r||r[c.field]!==c.old)throw Error('Source record mismatch');
      r[c.field]=c.value;
    }
    await mkdir(backupDir,{recursive:true});
    const backup=path.join(backupDir,path.basename(this.source)+'.'+randomUUID()+'.bak');
    await copyFile(this.source,backup,constants.COPYFILE_EXCL);
    if(await digest(backup)!==this.hash)throw Error('Backup hash mismatch');
    const temp=path.join(path.dirname(output),'.fc26-'+randomUUID()+'.tmp');
    try{
      await writeEaFile(backup,temp,data);
      const check=await readEaFile(temp,{version:'FC 26',tables:names});
      for(const c of changes){
        const r=check.databases[c.db]?.tables.find(t=>t.name===c.table)?.records[c.row];
        if(!r||r[c.field]!==c.value)throw Error('Output verification failed: '+c.field);
      }
      if(await digest(this.source)!==this.hash)throw Error('Source changed during save');
      await copyFile(temp,output,constants.COPYFILE_EXCL);
      return {output,backup,changes:changes.length};
    }finally{await rm(temp,{force:true});}
  }
}
