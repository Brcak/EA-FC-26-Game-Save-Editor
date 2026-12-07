import {test} from 'node:test';
import assert from 'node:assert/strict';
import {convert,editable,Session,digest} from '../core.mjs';
import {readTemplateDatabase} from 'eafc-db-kit';
import {mkdtemp,rm,access} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
test('field validation',()=>{assert.equal(convert('potential',80,'99'),99);assert.throws(()=>convert('potential',80,'100'));assert.throws(()=>convert('playerid',1,'2'));assert.throws(()=>convert('wage',100,'NaN'));assert.equal(editable('playerid',1),false);});
test('real bundled FC 26 database binary roundtrip',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'fc26-editor-'));
 try{
 const entry=fileURLToPath(import.meta.resolve('eafc-db-kit'));
 let folder=path.dirname(entry),source;
 for(let i=0;i<5;i++){const candidate=path.join(folder,'templates','FC 26','fifa_ng_db.db');try{await access(candidate);source=candidate;break;}catch{}folder=path.dirname(folder);}
 assert.ok(source,'FC 26 template not found');
 const parsed=await readTemplateDatabase({version:'FC 26',tables:['players']});assert.ok(parsed.databases.some(d=>d.tables.some(t=>t.name==='players')));
 const s=new Session();const tables=await s.open(source);assert.ok(tables[0].count>0);
 const original=await digest(source);const row=s.row(0,0);const v=row.overallrating?.value;assert.ok(Number.isInteger(v));
 const next=v===99?98:v+1;assert.equal(s.stage(0,0,{overallrating:String(next)}),1);
 const dest=path.join(dir,'edited.db');const r=await s.save(dest,path.join(dir,'backups'));assert.equal(await digest(r.backup),original);assert.equal(await digest(source),original);
 const check=new Session();await check.open(dest);assert.equal(check.row(0,0).overallrating.value,next);
 await assert.rejects(s.save(dest,path.join(dir,'backups')));
 }finally{await rm(dir,{recursive:true,force:true});}
});
