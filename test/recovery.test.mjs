import {test} from 'node:test';import assert from 'node:assert/strict';import {headerAt,recoverBytes} from '../recovery.mjs';import {Session} from '../core.mjs';import {loadTemplateMetadata} from 'eafc-db-kit';import {readFile,access} from 'node:fs/promises';import path from 'node:path';import {fileURLToPath} from 'node:url';
test('negative count is rejected; later intact FC 27 DB is decoded',async()=>{
 let folder=path.dirname(fileURLToPath(import.meta.resolve('eafc-db-kit'))),source;
 for(let i=0;i<5;i++){const candidate=path.join(folder,'templates','FC 27','fifa_ng_db.db');try{await access(candidate);source=candidate;break;}catch{}folder=path.dirname(folder);}
 assert.ok(source);const real=await readFile(source);const fake=Buffer.alloc(64);Buffer.from([0x44,0x42,0,8]).copy(fake);fake.writeInt32LE(64,8);fake.writeInt32LE(-1,16);assert.equal(headerAt(fake,0),null);
 const bytes=Buffer.concat([Buffer.alloc(128),fake,real]);const metadata=await loadTemplateMetadata('FC 27');const r=recoverBytes(bytes,metadata,['players']);assert.equal(r.report.decoded,1);assert.equal(r.report.offsets[0],192);assert.ok(r.report.rejected>=1);assert.ok(r.databases[0].tables.some(t=>t.name==='players'&&t.records.length>0));
 const s=new Session('FC 27');s.recovered=r;s.tables=[{name:'players',di:0,records:[{playerid:1,overallrating:80}]}];assert.equal(s.row(0,0).overallrating.editable,false);assert.throws(()=>s.stage(0,0,{overallrating:'99'}),/read-only/);await assert.rejects(s.save('x','y'),/Cannot write/);
});
test('out-of-range DB lengths and truncated headers are rejected',()=>{const b=Buffer.alloc(28);Buffer.from([0x44,0x42,0,8]).copy(b);b.writeInt32LE(500,8);b.writeInt32LE(1,16);assert.equal(headerAt(b,0),null);assert.equal(headerAt(b.subarray(0,4),0),null);});
