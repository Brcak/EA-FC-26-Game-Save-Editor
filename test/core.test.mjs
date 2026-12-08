import {test} from 'node:test';
import assert from 'node:assert/strict';
import {convert,editable,Session,digest,requireVersion,populatedPlayerTables} from '../core.mjs';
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
 const next=v===99?98:v+1;const skill=row.skillmoves.value===4?0:4;const foot=row.weakfootabilitytypecode.value===5?1:5;assert.equal(s.stage(0,0,{overallrating:String(next),skillmoves:String(skill),weakfootabilitytypecode:String(foot)}),3);
 const dest=path.join(dir,'edited.db');const r=await s.save(dest,path.join(dir,'backups'));assert.equal(await digest(r.backup),original);assert.equal(await digest(source),original);
 const check=new Session();await check.open(dest);assert.equal(check.row(0,0).overallrating.value,next);assert.equal(check.row(0,0).skillmoves.value,skill);assert.equal(check.row(0,0).weakfootabilitytypecode.value,foot);
 await assert.rejects(s.save(dest,path.join(dir,'backups')));
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('one-click presets stage independently and enforce star bounds',()=>{
 const s=new Session();s.tables=[{di:0,name:'players',records:[{playerid:1,overallrating:80,potential:85,skillmoves:3,weakfootabilitytypecode:3}]}];
 for(const n of [70,75,80,85,90,95,99]){s.stage(0,0,{overallrating:String(n),potential:String(n)});assert.equal(s.row(0,0).overallrating.value,n);assert.equal(s.row(0,0).potential.value,n);}
 for(const n of [1,2,3,4,5]){s.stage(0,0,{skillmoves:String(n-1),weakfootabilitytypecode:String(n)});assert.equal(s.row(0,0).skillmoves.value,n-1);assert.equal(s.row(0,0).weakfootabilitytypecode.value,n);}
 for(const [key,invalid] of [['skillmoves',[-1,5,1.5]],['weakfootabilitytypecode',[0,6,1.5]]])for(const n of invalid)assert.throws(()=>s.stage(0,0,{[key]:String(n)}));
 assert.equal(s.stage(0,0,{overallrating:'80'}),3);
});

test('edition validation and FC 27 bundled binary roundtrip',async()=>{assert.throws(()=>requireVersion('FC 99'));assert.equal(new Session('FC 27').version,'FC 27');const dir=await mkdtemp(path.join(os.tmpdir(),'fc27-editor-'));try{const entry=fileURLToPath(import.meta.resolve('eafc-db-kit'));let folder=path.dirname(entry),source;for(let i=0;i<5;i++){const candidate=path.join(folder,'templates','FC 27','fifa_ng_db.db');try{await access(candidate);source=candidate;break;}catch{}folder=path.dirname(folder);}assert.ok(source,'FC 27 bundled template not found');const s=new Session('FC 27');const tables=await s.open(source);assert.ok(tables.some(t=>t.count>0));const idx=tables.find(t=>t.count>0).i;const row=s.row(idx,0);assert.ok(Number.isInteger(row.overallrating.value));const next=row.overallrating.value===99?98:99;s.stage(idx,0,{overallrating:String(next)});const original=await digest(source);const dest=path.join(dir,'edited.db');await s.save(dest,path.join(dir,'backups'));const check=new Session('FC 27');await check.open(dest);assert.equal(check.row(idx,0).overallrating.value,next);assert.equal(await digest(source),original);}finally{await rm(dir,{recursive:true,force:true});}});

test('empty or unmapped embedded tables do not masquerade as editable players',()=>{const empty={name:'players',records:[]};const unmapped={name:'players',records:[{playerid:0,overallrating:0},{unknown:1}]};const usable={name:'players',records:[{playerid:123,overallrating:80}]};assert.deepEqual(populatedPlayerTables([empty,unmapped,usable]),[usable]);assert.deepEqual(populatedPlayerTables([empty,unmapped]),[]);});

test('mapped FC26 manager budgets can be staged and validated',()=>{const s=new Session('FC 26');s.tables=[{di:0,name:'career_managerpref',records:[{transferbudget:1200000,wagebudget:20000}]}];assert.equal(s.stage(0,0,{transferbudget:'1000000000',wagebudget:'500000'}),2);assert.equal(s.row(0,0).transferbudget.value,1000000000);assert.equal(s.undo().pending,0);assert.throws(()=>s.stage(0,0,{transferbudget:'-1'}));assert.throws(()=>s.stage(0,0,{transferbudget:'2147483521'}));const c=new Session('FC 27');c.career={};c.tables=s.tables;assert.equal(c.row(0,0).transferbudget.editable,false);assert.throws(()=>c.stage(0,0,{transferbudget:'10000000'}));});
