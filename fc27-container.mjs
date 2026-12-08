import { zstdCompressSync,zstdDecompressSync,constants,crc32 } from 'node:zlib';
const MAGIC=Buffer.from([0x28,0xb5,0x2f,0xfd]);
const DB=Buffer.from([0x44,0x42,0,8]);
const FOOTER=Buffer.from([0,1,0,0xfd,0x0d,0x39,0x10,2]);
const MAX=256*1024*1024;
export function outerCareerCrc(bytes){if(bytes.length<1174)throw Error('Truncated career checksum area');return crc32(bytes.subarray(1174))>>>0;}
export function validOuterCareerCrc(bytes){return bytes.length>=1174&&bytes.readUInt32LE(1142)===outerCareerCrc(bytes);}
export function frameInfo(bytes,start=0){
 if(start<0||start+5>bytes.length||!bytes.subarray(start,start+4).equals(MAGIC))throw Error('Invalid Zstandard magic');
 const d=bytes[start+4],single=!!(d&32),checksum=!!(d&4),flag=d>>>6;
 if(d&24)throw Error('Unsupported Zstandard frame flags');
 let p=start+5+(single?0:1);
 p+=[0,1,2,4][d&3];
 const n=flag===0?(single?1:0):[0,2,4,8][flag];
 if(!n||p+n>bytes.length)throw Error('Zstandard frame must declare content size');
 const rawSize=n===8?Number(bytes.readBigUInt64LE(p)):bytes.readUIntLE(p,n)+(n===2?256:0);p+=n;
 if(!Number.isSafeInteger(rawSize)||rawSize<1||rawSize>MAX)throw Error('Zstandard content size out of bounds');
 let last=false;
 while(!last){if(p+3>bytes.length)throw Error('Truncated Zstandard block');const h=bytes.readUIntLE(p,3);p+=3;last=!!(h&1);const type=(h>>>1)&3,size=h>>>3;if(type===3||size>131072)throw Error('Invalid Zstandard block');p+=type===1?1:size;if(p>bytes.length)throw Error('Truncated Zstandard block payload');}
 p+=checksum?4:0;if(p>bytes.length)throw Error('Truncated Zstandard checksum');
 return {rawSize,end:p};
}
export function decodeCareer(bytes){
 if(!Buffer.isBuffer(bytes)||bytes.length<1190||bytes.length>MAX||bytes.toString('ascii',0,8)!=='FBCHUNKS'||!bytes.subarray(1126,1174).includes(Buffer.from('SaveType_Career\0')))return null;
 if(bytes.readUInt32LE(14)!==bytes.length-1126)return null;
 let p=1174;
 while((p=bytes.indexOf(MAGIC,p))>=0&&p<Math.min(bytes.length,1024*1024)){
  const start=p++;if(start<16)continue;
  const rawSize=bytes.readUInt32LE(start-16),packedSize=bytes.readUInt32LE(start-8),end=start+packedSize;
  if(!rawSize||rawSize>MAX||!packedSize||bytes.readUInt32LE(start-12)!==0||bytes.readUInt32LE(start-4)!==0||end+FOOTER.length>bytes.length||!bytes.subarray(end,end+FOOTER.length).equals(FOOTER))continue;
  if(bytes.subarray(end+FOOTER.length).some(x=>x!==0))continue;
  const frame=frameInfo(bytes.subarray(start,end));if(frame.rawSize!==rawSize||frame.end!==packedSize)throw Error('Career Zstandard frame length mismatch');
  const raw=zstdDecompressSync(bytes.subarray(start,end),{maxOutputLength:rawSize});
  if(raw.length!==rawSize||raw.indexOf(DB)<0)throw Error('Career decompression did not yield a valid-size DB payload');
  return {raw,start,end,rawSize,packedSize,outerCrcValid:validOuterCareerCrc(bytes)};
 }
 return null;
}
export function encodeCareer(source,original,raw){
 if(!original||!Buffer.isBuffer(raw)||raw.length!==original.rawSize)throw Error('Career payload size changed');
 const check=decodeCareer(source);if(!check||check.start!==original.start||check.end!==original.end||!check.raw.equals(original.raw))throw Error('Career source changed');
 if(raw.equals(original.raw)){const copy=Buffer.from(source);copy.writeUInt32LE(outerCareerCrc(copy),1142);return copy;}
 const frame=zstdCompressSync(raw,{params:{[constants.ZSTD_c_compressionLevel]:5,[constants.ZSTD_c_contentSizeFlag]:1}});
 const info=frameInfo(frame);if(info.rawSize!==raw.length||info.end!==frame.length)throw Error('Invalid recompressed career frame');
 const end=original.start+frame.length;if(end+FOOTER.length>source.length)throw Error('Edited career exceeds original file capacity');
 const out=Buffer.alloc(source.length);source.copy(out,0,0,original.start);out.writeUInt32LE(frame.length,original.start-8);frame.copy(out,original.start);FOOTER.copy(out,end);out.writeUInt32LE(outerCareerCrc(out),1142);
 const verified=decodeCareer(out);if(!verified||!verified.outerCrcValid||!verified.raw.equals(raw))throw Error('Career recompression verification failed');return out;
}
export const ATTRIBUTE_CODES=Object.freeze({"gkkicking":"kqda","dribbling":"nEbM","shotpower":"ohpV","balance":"onkY","penalties":"AGsE","volleys":"Dydz","slidingtackle":"PhuM","defensiveawareness":"SJKz","jumping":"URGo","headingaccuracy":"aReg","aggression":"iTce","longpassing":"kerE","gkpositioning":"yfhq","curve":"YFaA","strength":"nmgT","shortpassing":"vObb","interceptions":"wWzG","finishing":"xJZL","gkhandling":"GBGj","sprintspeed":"NrcP","acceleration":"SPge","stamina":"XjDq","reactions":"YCnI","crossing":"wGOH","gkdiving":"xrSG","longshots":"CsBG","standingtackle":"CsyD","agility":"RRQB","freekickaccuracy":"VgKc","positioning":"XsFD","vision":"ZoOK","gkreflexes":"eYFI","composure":"jlQJ","ballcontrol":"MgwU"});
export const CAREER_FIELDS=Object.freeze({...Object.fromEntries(Object.entries(ATTRIBUTE_CODES).map(([name,code])=>[name,{code,lo:1,hi:99,depth:7}])),overallrating:{code:'UERs',lo:1,hi:99,depth:7},potential:{code:'mpuH',lo:1,hi:99,depth:7},skillmoves:{code:'BAPc',lo:0,hi:4,depth:3},weakfootabilitytypecode:{code:'aOBn',lo:1,hi:5,depth:3}});
const crcTable=Array.from({length:256},(_,v)=>{let c=v<<24;for(let j=0;j<8;j++)c=(c<<1)^((c>>>31)?0x04c11db7:0);return c>>>0;});
export function careerCrc(bytes){let c=0xffffffff;for(const x of bytes)c=((c<<8)^crcTable[(c>>>24)^x])>>>0;return c;}
function readBits(bytes,row,bit,depth){let v=0;for(let i=0;i<depth;i++)v|=((bytes[row+((bit+i)>>3)]>>((bit+i)&7))&1)<<i;return v;}
function setBits(bytes,row,bit,depth,value){for(let i=0;i<depth;i++){const p=bit+i,at=row+(p>>3),mask=1<<(p&7);bytes[at]=(bytes[at]&~mask)|(((value>>i)&1)?mask:0);}}
export function editCareerPlayers(original,data,changes){
 const out=Buffer.from(original),groups=new Map();
 for(const c of changes){if(c.table!=='players'||!Object.hasOwn(CAREER_FIELDS,c.field))throw Error('Unsupported compressed-career field: '+c.field);if(!Number.isInteger(c.db)||!Number.isInteger(c.row)||c.row<0)throw Error('Invalid career record index');let g=groups.get(c.db);if(!g)groups.set(c.db,g=[]);g.push(c);}
 for(const [di,edits] of groups){
  const db=data.databases[di],s=db?.offset;if(!Number.isInteger(s)||s<0||s+28>out.length||!out.subarray(s,s+4).equals(DB)||out.readUInt32LE(s+4)!==0)throw Error('Invalid career DB header');
  const length=out.readUInt32LE(s+8),count=out.readUInt32LE(s+16),base=s+28+count*8;
  if(length!==db.byteLength||count!==db.tableCount||count<1||count>4096||base>s+length||s+length>out.length||careerCrc(out.subarray(s,s+20))!==out.readUInt32LE(s+20)||careerCrc(out.subarray(s+24,base-4))!==out.readUInt32LE(base-4))throw Error('Career database CRC or bounds mismatch');
  const entries=Array.from({length:count},(_,i)=>({code:out.toString('ascii',s+24+i*8,s+28+i*8),at:base+out.readUInt32LE(s+28+i*8)}));
  const playerEntries=entries.filter(x=>x.code==='CZUM');if(playerEntries.length!==1)throw Error('Ambiguous player table');
  const t=playerEntries[0].at,end=Math.min(s+length,...entries.filter(x=>x.at>t).map(x=>x.at));
  const table=db.tables.find(x=>x.name==='players'&&x.shortName==='CZUM');if(!table||table.offset!==t||t<base||t+40>end||careerCrc(out.subarray(t,t+32))!==out.readUInt32LE(t+32)||careerCrc(out.subarray(t+36,end-4))!==out.readUInt32LE(end-4))throw Error('Career player table CRC or bounds mismatch');
  const rs=out.readUInt32LE(t+4),written=out.readUInt16LE(t+18),fc=out[t+24],rowStart=t+36+fc*16;
  if(rs<1||rs!==table.recordSize||rowStart+written*rs>end-4)throw Error('Career player row bounds mismatch');
  const offsets=[];for(let i=0;i<written;i++){const at=rowStart+i*rs;if(!(out[at+rs-1]&128))offsets.push(at);}
  if(offsets.length!==table.records.length)throw Error('Career valid player count mismatch');
  for(const c of edits){
   const rule=CAREER_FIELDS[c.field],f=table.fields.find(x=>x.name===c.field&&x.shortName===rule.code),at=offsets[c.row];
   if(!f||at===undefined||f.typeCode!==3||f.depth!==rule.depth||f.rangeLow!==rule.lo||!Number.isInteger(f.bitOffset)||f.bitOffset<0||f.bitOffset+f.depth>=rs*8)throw Error('Career field layout mismatch: '+c.field);
   const matching=Array.from({length:fc},(_,i)=>t+36+i*16).filter(p=>out.toString('ascii',p+8,p+12)===rule.code);
   if(matching.length!==1||out.readInt32LE(matching[0])!==3||out.readInt32LE(matching[0]+4)!==f.bitOffset||out.readInt32LE(matching[0]+12)!==f.depth)throw Error('Career field descriptor mismatch');
   if(!Number.isInteger(c.value)||c.value<rule.lo||c.value>rule.hi||readBits(out,at,f.bitOffset,f.depth)+rule.lo!==c.old)throw Error('Career field value or source mismatch: '+c.field);
   setBits(out,at,f.bitOffset,f.depth,c.value-rule.lo);
  }
  out.writeUInt32LE(careerCrc(out.subarray(t+36,end-4)),end-4);
 }
 return out;
}
