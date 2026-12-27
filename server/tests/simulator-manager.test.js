import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {createSimulatorManager} from '../src/simulator/manager.js';

test('manager waits for graceful child exit and does not force-kill it prematurely',async()=>{
 let heartbeat=null,child;const redis={isReady:true,get:async()=>heartbeat};const signals=[];
 const manager=createSimulatorManager({redis,waitMs:1000,shutdownWaitMs:1000,spawnWorker:matchId=>{
  child=new EventEmitter();child.exitCode=null;child.signalCode=null;child.kill=signal=>{signals.push(signal);if(signal==='SIGTERM')setTimeout(()=>{child.exitCode=0;child.emit('exit',0,null)},150);return true};
  heartbeat=JSON.stringify({matchId,status:'running',updatedAt:new Date().toISOString()});return child;
 }});
 assert.equal((await manager.ensure('test')).running,true);await manager.close();assert.deepEqual(signals,['SIGTERM']);assert.equal(child.exitCode,0);
});

test('manager validates bounded shutdown configuration',()=>{
 assert.throws(()=>createSimulatorManager({redis:{},shutdownWaitMs:0}),/shutdown wait/);assert.throws(()=>createSimulatorManager({redis:{},shutdownWaitMs:60001}),/shutdown wait/);
});
