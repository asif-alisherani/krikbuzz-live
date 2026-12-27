import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {PrismaClient} from '@prisma/client';
const url=process.env.TEST_SIMULATION_DATABASE_URL,redis=process.env.TEST_REDIS_URL;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

test('fictional worker survives an abrupt process restart with persistent sequences and snapshots',{skip:!url||!redis,timeout:100000},async()=>{
 const db=new PrismaClient({datasources:{db:{url}}}),id='worker-restart-'+randomUUID(),children=[];let logs='';
 const start=flag=>{const p=spawn(process.execPath,['server/src/simulator/index.js'],{cwd:process.cwd().endsWith('/server')?'..':'.',env:{...process.env,DATABASE_URL:url,REDIS_URL:redis,SIM_MATCH_ID:id,DEMO_TICK_MS:'600',FICTIONAL_FIXTURES_ENABLED:flag}});children.push(p);p.stdout.on('data',d=>logs+=d);p.stderr.on('data',d=>logs+=d);return p};
 const wait=async(p,predicate)=>{const deadline=Date.now()+40000;while(Date.now()<deadline){if(p.exitCode!==null||p.signalCode!==null)throw Error(`worker exited: ${logs}`);const match=await db.match.findUniqueOrThrow({where:{id}});if(predicate(match))return match;await sleep(35)}throw Error(`Timed out waiting for worker: ${logs}`)};
 const stop=async(p,signal)=>{if(p.exitCode!==null||p.signalCode!==null)return;await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{p.kill('SIGKILL');reject(Error('Worker did not exit'))},5000);p.once('exit',()=>{clearTimeout(timer);resolve()});p.kill(signal)})};
 try{
  await db.match.create({data:{id,team_a_id:'11111111-1111-4111-8111-111111111111',team_b_id:'22222222-2222-4222-8222-222222222222',overs_limit:5}});
  const first=start('true');let match=await wait(first,m=>m.last_seq>=2n);await stop(first,'SIGKILL');match=await db.match.findUniqueOrThrow({where:{id}});const stoppedSeq=match.last_seq,inning=await db.innings.findUniqueOrThrow({where:{id:match.current_innings_id}}),cycle=inning.cycle_id;
  assert.equal((await db.matchCycle.findUniqueOrThrow({where:{id:cycle}})).rotation_mode,'ROTATED');const lineup=await db.matchLineup.findMany({where:{cycle_id:cycle},orderBy:[{team_id:'asc'},{batting_order:'asc'}]});assert.equal(lineup.length,22);
  const second=start('false');await wait(second,m=>m.last_seq>=stoppedSeq+3n);await stop(second,'SIGTERM');match=await db.match.findUniqueOrThrow({where:{id}});const afterInning=await db.innings.findUniqueOrThrow({where:{id:match.current_innings_id}});assert.equal(afterInning.cycle_id,cycle);
  assert.deepEqual(await db.matchLineup.findMany({where:{cycle_id:cycle},orderBy:[{team_id:'asc'},{batting_order:'asc'}]}),lineup);
  const balls=await db.ball.findMany({where:{match_id:id},orderBy:{seq:'asc'}});assert.equal(balls.length,Number(match.last_seq));assert.deepEqual(balls.map(b=>Number(b.seq)),Array.from({length:balls.length},(_,i)=>i+1));
  assert.match(logs,/Simulator leader acquired/);
 }finally{for(const p of children)await stop(p,'SIGKILL').catch(()=>{});await db.$disconnect()}
});

test('SIGTERM waits for an in-flight locked delivery before releasing leadership',{skip:!url||!redis,timeout:100000},async()=>{
 const {default:pg}=await import('pg');const db=new PrismaClient({datasources:{db:{url}}}),locker=new pg.Client({connectionString:url}),id='graceful-stop-'+randomUUID();let child,output='',locked=false;
 const waitFor=async(fn,ms=40000)=>{const end=Date.now()+ms;while(Date.now()<end){if(child&&(child.exitCode!==null||child.signalCode!==null))throw Error(`Worker exited unexpectedly: ${output}`);const result=await fn();if(result)return result;await sleep(50)}throw Error(`Timed out waiting for worker: ${output}`)};
 try{
  await db.match.create({data:{id,team_a_id:'11111111-1111-4111-8111-111111111111',team_b_id:'22222222-2222-4222-8222-222222222222',overs_limit:5}});
  child=spawn(process.execPath,['server/src/simulator/index.js'],{cwd:process.cwd().endsWith('/server')?'..':'.',env:{...process.env,DATABASE_URL:url,REDIS_URL:redis,SIM_MATCH_ID:id,DEMO_TICK_MS:'600',FICTIONAL_FIXTURES_ENABLED:'true'}});child.stdout.on('data',d=>output+=d);child.stderr.on('data',d=>output+=d);
  await waitFor(async()=>{const m=await db.match.findUniqueOrThrow({where:{id}});return m.last_seq>=2n});
  await locker.connect();await locker.query('BEGIN');await locker.query('SELECT id FROM matches WHERE id=$1 FOR UPDATE',[id]);locked=true;const {rows:[{pid}]}=await locker.query('SELECT pg_backend_pid() AS pid');const match=await locker.query('SELECT last_seq FROM matches WHERE id=$1',[id]),stoppedSeq=BigInt(match.rows[0].last_seq);await locker.query("UPDATE matches SET next_ball_at=clock_timestamp()-interval '5 seconds' WHERE id=$1",[id]);
  await waitFor(async()=>{const rows=await db.$queryRaw`SELECT pid FROM pg_stat_activity WHERE ${pid}::int = ANY(pg_blocking_pids(pid))`;return rows.length>0});
  const exit=new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error(`Worker did not stop: ${output}`)),15000);child.once('exit',(code,signal)=>{clearTimeout(timer);resolve({code,signal})})});child.kill('SIGTERM');await sleep(300);assert.equal(child.exitCode,null,'Worker must wait for its active transaction');assert.equal(child.signalCode,null);
  await locker.query('COMMIT');locked=false;const result=await exit;assert.equal(result.code,0);const final=await db.match.findUniqueOrThrow({where:{id}});assert.equal(final.last_seq,stoppedSeq+1n);
  const balls=await db.ball.findMany({where:{match_id:id},orderBy:{seq:'asc'}});assert.deepEqual(balls.map(b=>Number(b.seq)),Array.from({length:balls.length},(_,i)=>i+1));
 }finally{if(locked)await locker.query('ROLLBACK').catch(()=>{});await locker.end().catch(()=>{});if(child&&child.exitCode===null&&child.signalCode===null){child.kill('SIGKILL');await new Promise(r=>child.once('exit',r))}await db.$disconnect()}
});
