const {test}=require('node:test');const assert=require('node:assert/strict');const {confirmClose}=require('../close-guard.cjs');
test('unsaved exit veto can be explicitly overridden or retained',()=>{for(const choice of [0,1]){let calls=0;confirmClose({preventDefault(){calls++}},{showMessageBoxSync(_win,options){assert.equal(options.cancelId,0);return choice;}},{});assert.equal(calls,choice);}});
