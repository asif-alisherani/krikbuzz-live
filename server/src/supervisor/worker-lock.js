import pg from 'pg';
const allowed=new Set(['simulator','outbox','ai','push','retention']);
/** Optional worker-side coordination. Every cooperating instance must enable it. */
export async function acquireWorkerLock(worker,{env=process.env,onLost=()=>process.exit(1)}={}){
 if(!allowed.has(worker))throw Error('Worker not allowed');
 if(env.WORKER_COORDINATION===undefined||env.WORKER_COORDINATION==='off')return null;
 if(env.WORKER_COORDINATION!=='required'||!env.DATABASE_URL)throw Error('Invalid worker coordination configuration');
 const client=new pg.Client({connectionString:env.PG_DIRECT_DATABASE_URL||env.DATABASE_URL,connectionTimeoutMillis:5000,application_name:`krikbuzz-worker-lock:${worker}`});let closing=false,owned=false,lost=false;
 const fail=()=>{if(owned&&!closing&&!lost){lost=true;onLost()}};client.on('error',fail);client.on('end',fail);
 try{await client.connect();const result=await client.query('SELECT pg_try_advisory_lock(hashtextextended($1,0)) AS acquired',[`krikbuzz:worker-owner:${worker}`]);if(!result.rows[0].acquired)throw Error('Another coordinated worker owns this service');owned=true;if(typeof process.send==='function')process.send({type:'worker-lock-acquired',worker});return {async close(){if(closing)return;closing=true;await client.end()}}}catch(e){closing=true;await client.end().catch(()=>{});throw e}
}
