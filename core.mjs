import { readEaFile, writeEaFile, readTemplateDatabase, parseEaFile, loadTemplateMetadata } from 'eafc-db-kit';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, mkdir, rm, realpath, stat, readFile, writeFile, rename } from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import {buildRoster,ROSTER_TABLES} from './roster.mjs';
import {recoverFile} from './recovery.mjs';
import {decodeCareer,encodeCareer,editCareerPlayers,CAREER_FIELDS,ATTRIBUTE_CODES} from './fc27-container.mjs';
const templates=new Map();
export function requireVersion(version){if(!['FC 26','FC 27'].includes(version))throw Error('Choose FC 26 or FC 27');return version;}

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
    if (Object.hasOwn(ATTRIBUTE_CODES,key) && (n<1 || n>99)) throw Error(key+' must be 1–99');
    if (/^(overallrating|potential|acceleration|sprintspeed|finishing|stamina|strength|agility|balance|reactions|ballcontrol|dribbling|shotpower|shortpassing|longpassing|vision|crossing|positioning|interceptions|standingtackle|slidingtackle|headingaccuracy|longshots|volleys|curve|freekickaccuracy|penalties|composure|gkdiving|gkhandling|gkkicking|gkpositioning|gkreflexes)$/.test(key.toLowerCase()) && (n<1 || n>99)) throw Error(key+' must be 1–99');
    if (/^(transferbudget|wagebudget|startofseasontransferbudget|startofseasonwagebudget)$/i.test(key) && (n<0 || n>2147483520)) throw Error(key+' must be 0–2147483520');
    if (/^skillmoves$/i.test(key) && (n<0 || n>4)) throw Error(key+' must be stored as 0–4 (displayed as 1–5 stars)');
    if (/^weakfootabilitytypecode$/i.test(key) && (n<1 || n>5)) throw Error(key+' must be 1–5');
    return n;
  }
  if(typeof old==='boolean') {
    if(raw !== 'true' && raw !== 'false') throw Error('Use true or false');
    return raw==='true';
  }
  if (String(raw).length>1024) throw Error('Text too long');
  return String(raw);
}
export function populatedPlayerTables(tables){
 return tables.filter(t=>t.name==='players'&&t.records.some(r=>Number.isSafeInteger(r.playerid)&&r.playerid>0&&Number.isSafeInteger(r.overallrating)&&r.overallrating>=1&&r.overallrating<=99));
}
export class Session {
  constructor(version='FC 26'){this.version=requireVersion(version);this.source=null;this.hash=null;this.tables=[];this.changes=new Map();this.undoStack=[];this.redoStack=[];this.roster=null;this.rosterWarning='';this.recovered=null;this.career=null;this.metadata=null;}
  async open(file) {
    this.source=await realpath(file);
    const folderEdition=this.source.split(/[\\/]+/).find(x=>/^EA SPORTS FC (26|27)$/i.test(x));
    if(folderEdition&&!folderEdition.toUpperCase().endsWith(this.version))throw Error('Save folder belongs to a different game. Select the matching edition.');
    const s=await stat(this.source);
    if(!s.isFile()||s.size>512*1024*1024) throw Error('Select a local save under 512 MB.');
    this.hash=await digest(this.source);this.tables=[];this.changes.clear();this.undoStack=[];this.redoStack=[];
    this.recovered=null;this.career=null;this.metadata=null;this.roster=null;this.rosterWarning='';
    if(this.version==='FC 27'&&s.size<=256*1024*1024){this.career=decodeCareer(await readFile(this.source));if(this.career)this.metadata=await loadTemplateMetadata(this.version);}
    let result;
    try{result=await this.load('players');}catch(e){
      const details=' ['+(e.code||'READ_FAILED')+']'+(Number.isSafeInteger(e.offset)?' at byte '+e.offset:'')+': '+e.message;
      if(this.career||this.version!=='FC 27'||e.code!=='INVALID_FORMAT'||!/Negative table count/i.test(e.message))throw Error(this.version+' save found, but could not decode player data'+details,{cause:e});
      const recovered=await recoverFile(this.source,this.version,ROSTER_TABLES);
      if(recovered.report.scanLimit||!populatedPlayerTables(recovered.databases.flatMap(d=>d.tables)).length)throw Error('FC 27 container could not be recovered'+details+'; scan: '+JSON.stringify(recovered.report)+'. No changes were made.');
      this.recovered=recovered;
      result=await this.load('players');
    }
    if(!populatedPlayerTables(this.tables).length)throw Error(this.version+' save found, but no populated, mapped player table with valid player IDs and ratings was decoded. Verify the edition and send a copy of the save for compatibility testing.');
    try{const data=this.recovered??await this.readSource(ROSTER_TABLES);
      if(!templates.has(this.version))templates.set(this.version,readTemplateDatabase({version:this.version,tables:['playernames','dcplayernames','teams']}).catch(()=>null));
      this.roster=buildRoster(data,await templates.get(this.version));
    }catch(e){this.rosterWarning='Roster lookup unavailable: '+e.message;}
    if(await digest(this.source)!==this.hash)throw Error('Source changed during open');
    return result.map(t=>({...t,hasPlayers:populatedPlayerTables([this.tables[t.i]]).length>0}));
  }
  async readSource(tables){
    if(this.career)return parseEaFile(this.career.raw,{metadata:this.metadata,tables});
    return readEaFile(this.source,{version:this.version,tables});
  }
  async load(name) {
    if(!this.source) throw Error('Open a save first');
    if(!/^[a-zA-Z0-9_]{1,100}$/.test(name)) throw Error('Invalid table name');
    if(await digest(this.source)!==this.hash) throw Error('Source changed; reopen it');
    const data=this.recovered??await this.readSource([name]);
    this.tables=data.databases.flatMap((d,di)=>d.tables.flatMap((t,ti)=>!this.recovered||t.name===name?[{di,ti,name:t.name,records:t.records}]:[]));
    return this.tables.map((t,i)=>({i,name:t.name,db:t.di,count:t.records.length}));
  }
  key(t,row,field){return JSON.stringify([t.di,t.name,row,field]);}
  fieldEditable(t,key,value){return !this.recovered&&editable(key,value)&&(!this.career||(t.name==='players'&&Object.hasOwn(CAREER_FIELDS,key)&&typeof value==='number'));}
  row(table,row) {
    const t=this.tables[table],r=t?.records[row];if(!r)throw Error('Invalid row');
    return Object.fromEntries(Object.entries(r).map(([k,v])=>[k,{value:this.changes.get(this.key(t,row,k))?.value??v,editable:this.fieldEditable(t,k,v)}]));
  }
  clubInfo(table){
    const t=this.tables[table];const idx=t?.name==='players'?this.roster?.indexes.get(t.di):null;
    return {clubs:idx?.clubs||[],careerId:idx?.careerId??null,warning:this.rosterWarning||(!idx?.clubs.length?'No roster membership records found in this database.':'')};
  }
  page(table,query='',offset=0,club=null) {
    const t=this.tables[table];if(!t)throw Error('Select a table');
    const q=String(query).toLowerCase().trim();let total=0;const rows=[];
    const idx=t.name==='players'?this.roster?.indexes.get(t.di):null;
    if(club!==null&&(!Number.isSafeInteger(club)||!idx?.clubs.some(c=>c.id===club)))throw Error('Invalid club filter');
    for(let i=0;i<t.records.length;i++){
      const r=t.records[i],person=idx?.byId.get(r.playerid);
      if(club!==null&&!person?.teams.some(c=>c.id===club))continue;
      const searchable=person?[person.search,...person.teams.map(c=>c.name)]:[];
      if(q&&![...searchable,...Object.values(r)].some(v=>String(v).toLowerCase().includes(q)))continue;
      if(total>=offset&&rows.length<100){
        const fields=Object.keys(r);const preferred=['playerid','teamid','firstname','lastname','commonname','teamname','overallrating','potential','wage','value','transferbudget'];
        const keys=[...new Set([...preferred.filter(k=>fields.includes(k)),...fields])].slice(0,8);
        const value=k=>this.changes.get(this.key(t,i,k))?.value??r[k];
        const summary=person?[person.name,person.teams.map(c=>c.name).join(', '),'OVR '+(value('overallrating')??'—'),'POT '+(value('potential')??'—'),'ID '+r.playerid].filter(Boolean).join(' • '):keys.map(k=>k+': '+String(value(k))).join(' | ');
        rows.push({i,summary,name:person?.name||null});
      }total++;
    }return {rows,total};
  }
  prepare(table,row,values){
    if(this.recovered)throw Error('Recovered FC 27 data is read-only until the container writer is validated.');
    const t=this.tables[table],r=t?.records[row];if(!r)throw Error('Invalid row');
    const pending=[];
    for(const [field,raw] of Object.entries(values)){
      if(!Object.hasOwn(r,field))throw Error('Unknown field');
      if(!this.fieldEditable(t,field,r[field]))throw Error('Protected or unsupported field: '+field);
      const value=convert(field,r[field],raw);pending.push([this.key(t,row,field),{db:t.di,table:t.name,row,field,value,old:r[field]}]);
    }
    return pending;
  }
  apply(pending){
    const delta=[];
    for(const [key,c] of pending){
      const before=this.changes.get(key),after=c.value===c.old?undefined:c;
      if(before?.value===after?.value)continue;
      delta.push({key,before,after});
      if(after)this.changes.set(key,after);else this.changes.delete(key);
    }
    if(delta.length){this.undoStack.push(delta);if(this.undoStack.length>100)this.undoStack.shift();this.redoStack=[];}
    return this.changes.size;
  }
  stage(table,row,values){return this.apply(this.prepare(table,row,values));}
  history(){return {pending:this.changes.size,undo:this.undoStack.length>0,redo:this.redoStack.length>0};}
  undo(){const delta=this.undoStack.pop();if(delta){for(const {key,before} of delta){if(before)this.changes.set(key,before);else this.changes.delete(key);}this.redoStack.push(delta);}return this.history();}
  redo(){const delta=this.redoStack.pop();if(delta){for(const {key,after} of delta){if(after)this.changes.set(key,after);else this.changes.delete(key);}this.undoStack.push(delta);}return this.history();}
  bulk(table,rows,field,value){
    const t=this.tables[table];
    if(!t||t.name!=='players'||field!=='fullupgrade'&&!Object.hasOwn(CAREER_FIELDS,field))throw Error('Bulk presets require the players table and a supported field');
    if(!Array.isArray(rows)||rows.length<1||rows.length>1000||rows.some(i=>!Number.isInteger(i)))throw Error('Select 1–1000 players');
    const pending=[];
    for(const row of new Set(rows)){
      const r=t.records[row];if(!r||!Number.isSafeInteger(r.playerid)||r.playerid<=0)throw Error('Selected row is not a compatible player');
      if(field==='fullupgrade'){
        const target=convert('overallrating',r.overallrating,value);
        if(!Number.isInteger(target)||target<1||target>99)throw Error('Full upgrade must be 1–99');
        const attributes=Object.keys(ATTRIBUTE_CODES).filter(k=>this.fieldEditable(t,k,r[k])&&Number.isInteger(r[k]));
        if(attributes.length!==Object.keys(ATTRIBUTE_CODES).length||!Number.isInteger(r.overallrating)||!Number.isInteger(r.potential))throw Error('Full upgrade requires all 34 mapped attributes, overall and potential');
        const currentPotential=this.changes.get(this.key(t,row,'potential'))?.value??r.potential;
        const values=Object.fromEntries(attributes.map(k=>[k,String(target)]));
        values.overallrating=String(target);values.potential=String(Math.max(target,currentPotential));
        pending.push(...this.prepare(table,row,values));
      }else{
        if(typeof r[field]!=='number')throw Error('Selected row lacks the requested attribute');
        pending.push(...this.prepare(table,row,{[field]:value}));
      }
    }
    return this.apply(pending);
  }
  async save(output,backupDir,{replaceOriginal=false}={}){
    if(this.recovered)throw Error('Cannot write a recovered FC 27 container.');
    if(!this.source||!this.changes.size)throw Error('No staged changes');
    // Windows TEMP may use an 8.3 alias. Resolve existing paths before comparing.
    let canonicalOutput;
    try{canonicalOutput=await realpath(output);}catch(e){if(e.code!=='ENOENT')throw e;canonicalOutput=path.join(await realpath(path.dirname(path.resolve(output))),path.basename(output));}
    const normalize=p=>process.platform==='win32'?path.resolve(p).toLowerCase():path.resolve(p);
    const same=normalize(canonicalOutput)===normalize(this.source);
    if(replaceOriginal&&same)output=this.source;
    if(same!==replaceOriginal)throw Error(replaceOriginal?'Replacement must target the opened save':'Choose a new filename');
    if(replaceOriginal&&(!this.career||!/^CmMgr[CL]\d{17}$/.test(path.basename(this.source))))throw Error('Replacement is limited to recognized FC 27 career files; use a new copy instead.');
    if(await digest(this.source)!==this.hash)throw Error('Source changed; reopen it');
    const changes=[...this.changes.values()];
    const names=[...new Set(changes.map(c=>c.table))];
    const data=await this.readSource(names);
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
      let check;
      if(this.career){
        const raw=editCareerPlayers(this.career.raw,data,changes);
        const encoded=encodeCareer(await readFile(backup),this.career,raw);
        await writeFile(temp,encoded,{flag:'wx'});
        const reopened=decodeCareer(await readFile(temp));if(!reopened||!reopened.outerCrcValid||!reopened.raw.equals(raw))throw Error('Career export payload mismatch');
        check=parseEaFile(reopened.raw,{metadata:this.metadata,tables:names});
      }else{await writeEaFile(backup,temp,data);check=await readEaFile(temp,{version:this.version,tables:names});}
      for(const c of changes){
        const r=check.databases[c.db]?.tables.find(t=>t.name===c.table)?.records[c.row];
        if(!r||r[c.field]!==c.value)throw Error('Output verification failed: '+c.field);
      }
      if(await digest(this.source)!==this.hash)throw Error('Source changed during save');
      if(replaceOriginal){await rename(temp,output);}
      else await copyFile(temp,output,constants.COPYFILE_EXCL);
      return {output,backup,changes:changes.length,replaced:replaceOriginal};
    }finally{await rm(temp,{force:true});}
  }
}
