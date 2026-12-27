/** Draft cross-process leader fence. Not yet connected to the IPC server. */
import pg from 'pg';import {randomUUID} from 'node:crypto';
const LOCK_A=1262638931,LOCK_B=1465012818;
export async function acquireSupervisorOwnership({connectionString,nodeEnv,mode,onLost=()=>{}}){
 if(!['development','test','production'].includes(nodeEnv)||!['development','competition'].includes(mode))throw Error('Supervisor ownership disabled');
 const client=new pg.Client({connectionString,connectionTimeoutMillis:5000});let released=false,owned=false,lost=false;const owner=randomUUID();
 const markLost=()=>{if(owned&&!released&&!lost){lost=true;onLost()}};client.on('error',markLost);client.on('end',markLost);
 try{
  await client.connect();const lock=await client.query('SELECT pg_try_advisory_lock($1,$2) AS ok',[LOCK_A,LOCK_B]);if(!lock.rows[0].ok)throw Object.assign(Error('Another supervisor owns the database lock'),{code:'OWNERSHIP_BUSY'});
  await client.query('BEGIN');const row=await client.query('SELECT dirty FROM worker_supervisor_ownership WHERE singleton=true FOR UPDATE');if(row.rows.length!==1)throw Error('Ownership record missing');if(row.rows[0].dirty)throw Object.assign(Error('Previous supervisor did not shut down cleanly; manual recovery required'),{code:'RECOVERY_REQUIRED'});
  await client.query('UPDATE worker_supervisor_ownership SET dirty=true,owner_id=$1,updated_at=clock_timestamp() WHERE singleton=true',[owner]);await client.query('COMMIT');owned=true;
  return {
   ownerId:owner,
   assertOwned(){if(released||lost)throw Error('Supervisor ownership lost')},
   // The trusted service must first stop and verify every owned child. No PID or caller assertion is accepted over IPC.
   async releaseClean({childrenDrained}){if(childrenDrained!==true)throw Error('Children must be drained before clean release');if(released||lost)throw Error('Supervisor ownership lost');const updated=await client.query('UPDATE worker_supervisor_ownership SET dirty=false,owner_id=NULL,updated_at=clock_timestamp() WHERE singleton=true AND owner_id=$1 AND dirty=true RETURNING singleton',[owner]);if(updated.rowCount!==1)throw Error('Supervisor ownership changed');released=true;await client.query('SELECT pg_advisory_unlock($1,$2)',[LOCK_A,LOCK_B]);await client.end()},
   // Close without clearing the marker for testing or unclean failure handling.
   async abandon(){if(released)return;released=true;await client.end()},
  };
 }catch(e){await client.query('ROLLBACK').catch(()=>{});released=true;await client.end().catch(()=>{});throw e}
}
