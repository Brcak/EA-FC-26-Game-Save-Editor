import {test} from 'node:test';import assert from 'node:assert/strict';import {parseEaFile} from 'eafc-db-kit';
test('strict upstream parser is retained: a negative table count is not silently skipped',()=>{const bad=Buffer.alloc(64);Buffer.from([0x44,0x42,0,8]).copy(bad);bad.writeInt32LE(64,8);bad.writeInt32LE(-1,16);assert.throws(()=>parseEaFile(bad),/Negative table count/);});
