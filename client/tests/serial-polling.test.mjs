import {test} from 'node:test';
import assert from 'node:assert/strict';
import {startSerialPolling} from '../src/serial-polling.js';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
test('slow polling never overlaps or cancels on a faster timer',async()=>{
 let calls=0,active=0,max=0,release;
 const stop=startSerialPolling(async signal=>{calls++;active++;max=Math.max(max,active);if(calls===1)await new Promise(r=>{release=r});assert.equal(signal.aborted,false);active--;},{intervalMs:5});
 try{await wait(25);assert.equal(calls,1);release();await wait(25);assert.ok(calls>1);assert.equal(max,1);}finally{release?.();stop();}
});
test('cleanup aborts an active request and stops subsequent polls',async()=>{
 let calls=0,observed,errors=0;
 const stop=startSerialPolling(async signal=>{calls++;observed=signal;await new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));},{intervalMs:5,onError:()=>errors++});
 stop();await wait(20);assert.equal(observed.aborted,true);assert.equal(calls,1);assert.equal(errors,0);
});
