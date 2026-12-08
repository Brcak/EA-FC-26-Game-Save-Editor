import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readEaFile} from 'eafc-db-kit';
import {Session,digest} from '../core.mjs';
import {mkdtemp,readFile,writeFile,rm,access} from 'node:fs/promises';
import os from 'node:os';import path from 'node:path';import {fileURLToPath} from 'node:url';
test('negative table count decoy before nonoverlapping FC 27 DB: edit and verified export',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'fc27-scanner-'));
 try{
 let folder=path.dirname(fileURLToPath(import.meta.resolve('eafc-db-kit'))),source;
 for(let i=0;i<5;i++){const candidate=path.join(folder,'templates','FC 27','fifa_ng_db.db');try{await access(candidate);source=candidate;break;}catch{}folder=path.dirname(folder);}
 assert.ok(source);const real=await readFile(source);
 const prefix=Buffer.alloc(256);Buffer.from('Synthetic career').copy(prefix,18);
 const fake=Buffer.alloc(64);Buffer.from([0x44,0x42,0,8]).copy(fake);fake.writeInt32LE(64,8);fake.writeInt32LE(-1,16);
 const trailer=Buffer.from('unchanged synthetic trailer');
 const bad=path.join(dir,'CmMgrBroken');await writeFile(bad,Buffer.concat([prefix,fake,trailer]));
 await assert.rejects(readEaFile(bad,{version:'FC 27',tables:['players']}),/Negative table count/);
 const career=path.join(dir,'CmMgrSynthetic');await writeFile(career,Buffer.concat([prefix,fake,real,trailer]));
 const original=await digest(career);const s=new Session('FC 27');const tables=await s.open(career);
 assert.equal(s.recovered,null,'normal reader must work, not read-only fallback');
 const idx=tables.find(t=>t.hasPlayers).i;const row=s.row(idx,0);assert.ok(row.overallrating.editable);
 const next=row.overallrating.value===99?98:99;s.stage(idx,0,{overallrating:String(next)});
 const output=path.join(dir,'CmMgrEdited');await s.save(output,path.join(dir,'backups'));
 const updated=await readFile(output);assert.equal(updated.length,prefix.length+fake.length+real.length+trailer.length);
 assert.deepEqual(updated.subarray(0,prefix.length+fake.length),Buffer.concat([prefix,fake]));
 assert.deepEqual(updated.subarray(-trailer.length),trailer);assert.equal(await digest(career),original);
 const check=new Session('FC 27');await check.open(output);assert.equal(check.row(idx,0).overallrating.value,next);
 }finally{await rm(dir,{recursive:true,force:true});}
});
