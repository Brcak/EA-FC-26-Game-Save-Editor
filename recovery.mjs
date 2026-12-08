import {parseEaFile,loadTemplateMetadata} from 'eafc-db-kit';
import {readFile,stat} from 'node:fs/promises';
const MAGIC=Buffer.from([0x44,0x42,0,8]);
const MAX_BYTES=512*1024*1024,MAX_CANDIDATES=128,MAX_TABLES=4096;
// Only recover intact known-format embedded databases. Never modify the container.
export function headerAt(bytes,start){
 if(start<0||start+28>bytes.length||!bytes.subarray(start,start+4).equals(MAGIC))return null;
 const flag=bytes[start+4];if(flag>1||bytes[start+5]||bytes[start+6]||bytes[start+7])return null;
 const read=(p)=>flag?bytes.readInt32BE(p):bytes.readInt32LE(p);
 const uread=(p)=>flag?bytes.readUInt32BE(p):bytes.readUInt32LE(p);
 const length=read(start+8),count=read(start+16);
 if(length<28||length>bytes.length-start||count<1||count>MAX_TABLES||28+8*count>length)return null;
 const base=28+8*count,offsets=[],names=new Set();
 for(let i=0;i<count;i++){
  const p=start+24+i*8,name=bytes.toString('latin1',p,p+4),relative=base+uread(p+4);
  if(!/^[ -~]{4}$/.test(name)||names.has(name)||relative+36>length)return null;
  names.add(name);offsets.push(relative);
 }
 offsets.sort((a,b)=>a-b);
 if(offsets.some((x,i)=>x+36>(offsets[i+1]??length)))return null;
 return {length,count};
}
export function recoverBytes(bytes,metadata,tables,parse=parseEaFile){
 const report={bytes:bytes.length,signatures:0,rejected:0,validHeaders:0,decoded:0,offsets:[],failures:[],scanLimit:false};
 const databases=[];
 let cursor=0;
 while(cursor<bytes.length){
  const start=bytes.indexOf(MAGIC,cursor);if(start<0)break;
  if(report.signatures>=MAX_CANDIDATES){report.scanLimit=true;break;}
  report.signatures++;cursor=start+1;
  const h=headerAt(bytes,start);if(!h){report.rejected++;continue;}
  report.validHeaders++;
  const slice=bytes.subarray(start,start+h.length);
  const decode=selectors=>{const db=parse(slice,{metadata,tables:selectors}).databases[0];if(!db||db.byteLength!==h.length||db.tableCount!==h.count)throw Error('Database bounds mismatch');return db;};
  const failure=(e,table)=>{if(report.failures.length<24)report.failures.push({dbOffset:start,table,code:e.code||'ERROR',offset:Number.isSafeInteger(e.offset)?start+e.offset:null,message:String(e.message).slice(0,180)});};
  let db;
  try{db=decode(tables);}catch(e){
   failure(e,'combined');
   // An unsupported name/club table must not hide readable player records.
   for(const table of tables){
    try{const one=decode([table]);if(!db)db={...one,tables:[]};db.tables.push(...one.tables);}
    catch(error){failure(error,table);}
   }
  }
  if(db?.tables.length){databases.push({...db,index:databases.length,offset:start});report.decoded++;report.offsets.push(start);cursor=start+h.length;}
  else report.rejected++;
 }
 return {databases,report};
}
export async function recoverFile(file,version,tables){
 const s=await stat(file);if(!s.isFile()||s.size>MAX_BYTES)throw Error('Save exceeds recovery size limit');
 const bytes=await readFile(file);if(bytes.length>MAX_BYTES)throw Error('Save exceeds recovery size limit');
 const metadata=await loadTemplateMetadata(version);
 return recoverBytes(bytes,metadata,tables);
}
