import pg from 'pg';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,workers=['ai','outbox','push','simulator'];
/** Internal recovery primitive, not a remotely exposed endpoint. Never kills processes. */
export async function recoverSupervisor({connectionString,actorId,reason,nodeEnv,mode,allWorkersCoordinated}){
 if(!['development','test','production'].includes(nodeEnv)||!['development','competition'].includes(mode)||allWorkersCoordinated!==true)throw Error('Supervisor recovery disabled');
 if(!UUID.test(actorId||'')||typeof reason!=='string'||reason.trim()!==reason||reason.length<5||reason.length>200||/[\u0000-\u001f\u007f]/.test(reason))throw Error('Invalid recovery request');
 const client=new pg.Client({connectionString,connectionTimeoutMillis:5000});client.on('error',()=>{});
 try{
  await client.connect();let lock=await client.query('SELECT pg_try_advisory_lock($1,$2) AS ok',[1262638931,1465012818]);if(!lock.rows[0].ok)throw Object.assign(Error('Supervisor is active'),{code:'SUPERVISOR_ACTIVE'});
  // Hold every participating worker lock until the recovery transaction has committed.
  for(const worker of workers){lock=await client.query('SELECT pg_try_advisory_lock(hashtextextended($1,0)) AS ok',[`krikbuzz:worker-owner:${worker}`]);if(!lock.rows[0].ok)throw Object.assign(Error('Coordinated workers are still active'),{code:'WORKERS_ACTIVE'})}
  await client.query('BEGIN');const actors=await client.query('SELECT role,is_active FROM users WHERE id=$1::uuid FOR UPDATE',[actorId]);if(!actors.rows[0]?.is_active||actors.rows[0].role!=='ADMIN')throw Object.assign(Error('Administrator required'),{code:'FORBIDDEN'});
  const row=(await client.query('SELECT dirty,owner_id FROM worker_supervisor_ownership WHERE singleton=true FOR UPDATE')).rows[0];if(!row?.dirty||!row.owner_id)throw Object.assign(Error('No dirty supervisor to recover'),{code:'NOT_DIRTY'});
  const unknown=await client.query("UPDATE worker_control_requests SET status='UNKNOWN',claim_token=NULL WHERE status='CLAIMED' RETURNING id");
  for(const r of unknown.rows)await client.query("INSERT INTO worker_control_audit(request_id,event) VALUES ($1::uuid,'UNKNOWN')",[r.id]);
  await client.query('INSERT INTO worker_supervisor_recovery_audit(actor_id,prior_owner_id,reason,unresolved_count) VALUES ($1::uuid,$2::uuid,$3,$4)',[actorId,row.owner_id,reason,unknown.rowCount]);
  await client.query('UPDATE worker_supervisor_ownership SET dirty=false,owner_id=NULL,updated_at=clock_timestamp() WHERE singleton=true');await client.query('COMMIT');return {status:'RECOVERED',unresolved:unknown.rowCount};
 }catch(e){await client.query('ROLLBACK').catch(()=>{});throw e}finally{await client.end().catch(()=>{})}
}
