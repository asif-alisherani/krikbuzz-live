import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import net from 'node:net';
import {PrismaClient} from '@prisma/client';
const url=process.env.TEST_SIMULATION_DATABASE_URL,redis=process.env.TEST_REDIS_URL;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

test('simulator recovers after its PostgreSQL connections are cut through a local test proxy',{skip:!url||!redis,timeout:100000},async()=>{
 const source=new URL(url);if(!['127.0.0.1','localhost','::1','[::1]'].includes(source.hostname))throw Error('Outage proxy test only supports a disposable local database');
 const db=new PrismaClient({datasources:{db:{url}}}),id='db-outage-'+randomUUID(),sockets=new Set(),children=[];let blocked=false,logs='';
 const proxy=net.createServer(client=>{if(blocked){client.destroy();return}const upstream=net.connect({host:source.hostname.replace(/^\[|\]$/g,''),port:Number(source.port||5432)});sockets.add(client);sockets.add(upstream);client.on('error',()=>{});upstream.on('error',()=>client.destroy());client.on('close',()=>{sockets.delete(client);upstream.destroy()});upstream.on('close',()=>{sockets.delete(upstream);client.destroy()});client.pipe(upstream).pipe(client)});
 const stop=async p=>{if(p.exitCode!==null||p.signalCode!==null)return;await new Promise(resolve=>{const t=setTimeout(()=>p.kill('SIGKILL'),5000);p.once('exit',()=>{clearTimeout(t);resolve()});p.kill('SIGTERM')})};
 try{
  await new Promise((resolve,reject)=>{proxy.once('error',reject);proxy.listen(0,'127.0.0.1',resolve)});const proxied=new URL(url);proxied.hostname='127.0.0.1';proxied.port=String(proxy.address().port);
  const start=()=>{const p=spawn(process.execPath,['server/src/simulator/index.js'],{cwd:process.cwd().endsWith('/server')?'..':'.',env:{...process.env,DATABASE_URL:proxied.toString(),REDIS_URL:redis,SIM_MATCH_ID:id,DEMO_TICK_MS:'600',FICTIONAL_FIXTURES_ENABLED:'true'}});children.push(p);p.stdout.on('data',d=>logs+=d);p.stderr.on('data',d=>logs+=d);return p};
  const waitFor=async(p,minimum)=>{const deadline=Date.now()+40000;while(Date.now()<deadline){if(p.exitCode!==null||p.signalCode!==null)throw Error(`Worker exited early: ${logs}`);const m=await db.match.findUniqueOrThrow({where:{id}});if(m.last_seq>=minimum)return m;await sleep(60)}throw Error(`Worker did not reach expected sequence: ${logs}`)};
  await db.match.create({data:{id,team_a_id:'11111111-1111-4111-8111-111111111111',team_b_id:'22222222-2222-4222-8222-222222222222',overs_limit:5}});
  const first=start();let match=await waitFor(first,2n),inning=await db.innings.findUniqueOrThrow({where:{id:match.current_innings_id}}),cycle=inning.cycle_id;assert.equal((await db.matchCycle.findUniqueOrThrow({where:{id:cycle}})).rotation_mode,'ROTATED');
  // Cut only this worker's connections, not the PostgreSQL server or other tests.
  blocked=true;const exit=new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error(`Worker failed to exit after connection loss: ${logs}`)),15000);first.once('exit',(code,signal)=>{clearTimeout(t);resolve({code,signal})})});for(const s of sockets)s.destroy();const terminated=await exit;assert.notEqual(terminated.code,0);assert.match(logs,/leadership connection (lost|ended)/i);
  match=await db.match.findUniqueOrThrow({where:{id}});const stoppedSeq=match.last_seq;assert.ok(stoppedSeq>=2n);blocked=false;
  const second=start();await waitFor(second,stoppedSeq+3n);await stop(second);match=await db.match.findUniqueOrThrow({where:{id}});inning=await db.innings.findUniqueOrThrow({where:{id:match.current_innings_id}});assert.equal(inning.cycle_id,cycle);
  const balls=await db.ball.findMany({where:{match_id:id},orderBy:{seq:'asc'}});assert.equal(balls.length,Number(match.last_seq));assert.deepEqual(balls.map(b=>Number(b.seq)),Array.from({length:balls.length},(_,i)=>i+1));
  assert.equal(await db.outboxEvent.count({where:{match_id:id,event_type:'BALL_COMMITTED'}}),balls.length);assert.equal(await db.matchLineup.count({where:{cycle_id:cycle}}),22);
 }finally{for(const p of children)await stop(p).catch(()=>{});for(const s of sockets)s.destroy();await new Promise(resolve=>proxy.close(()=>resolve()));await db.$disconnect()}
});
