import {randomUUID} from 'node:crypto';
/** Unintegrated transaction primitive. No HTTP route or command executor calls this. */
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const workers=new Set(['simulator','outbox','ai','push']),actions=new Set(['start','stop','restart']);
export async function recordWorkerRequest(db,{id,actorId,worker,action,reason,mode,ttlSeconds=60}){
 if(!['development','competition'].includes(mode))throw Object.assign(Error('Worker control restricted'),{code:'MODE_RESTRICTED'});
 if(!UUID.test(id||'')||!UUID.test(actorId||'')||!workers.has(worker)||!actions.has(action)||typeof reason!=='string'||reason.trim()!==reason||reason.length<5||reason.length>200||/[\u0000-\u001f\u007f]/.test(reason)||!Number.isSafeInteger(ttlSeconds)||ttlSeconds<1||ttlSeconds>300)throw Object.assign(Error('Invalid request'),{code:'INVALID_INPUT'});
 return db.$transaction(async tx=>{
  const actors=await tx.$queryRaw`SELECT id,role,is_active FROM users WHERE id=${actorId}::uuid FOR UPDATE`;
  if(!actors[0]?.is_active||actors[0].role!=='ADMIN')throw Object.assign(Error('Admin required'),{code:'FORBIDDEN'});
  // Idempotency is strict: reuse is allowed only for the exact same actor and request payload.
  const inserted=await tx.$queryRaw`INSERT INTO worker_control_requests (id,actor_id,worker,action,reason,expires_at) VALUES (${id}::uuid,${actorId}::uuid,${worker},${action},${reason},clock_timestamp()+(${ttlSeconds} * interval '1 second')) ON CONFLICT (id) DO NOTHING RETURNING id,status`;
  if(inserted.length){await tx.$executeRaw`INSERT INTO worker_control_audit(request_id,event) VALUES (${id}::uuid,'REQUESTED')`;return {id,status:'PENDING',created:true}}
  const existing=await tx.$queryRaw`SELECT id,actor_id,worker,action,reason,status FROM worker_control_requests WHERE id=${id}::uuid`;
  const row=existing[0];if(!row||row.actor_id!==actorId||row.worker!==worker||row.action!==action||row.reason!==reason)throw Object.assign(Error('Request ID conflict'),{code:'ID_CONFLICT'});
  return {id,status:row.status,created:false};
 });
}

/** One-way durable claim. Unresolved CLAIMED requests require operator reconciliation; never auto-retry. */
export async function claimWorkerRequest(db,{id,mode}){
 if(!['development','competition'].includes(mode))throw Object.assign(Error('Worker control restricted'),{code:'MODE_RESTRICTED'});
 if(!UUID.test(id||''))throw Object.assign(Error('Invalid request'),{code:'INVALID_INPUT'});
 return db.$transaction(async tx=>{
  const rows=await tx.$queryRaw`SELECT id,actor_id,worker,action,status,expires_at <= clock_timestamp() AS expired FROM worker_control_requests WHERE id=${id}::uuid FOR UPDATE`;
  const row=rows[0];if(!row||row.status!=='PENDING')return null;
  const actors=await tx.$queryRaw`SELECT role,is_active FROM users WHERE id=${row.actor_id}::uuid FOR UPDATE`;
  const outcome=row.expired?'EXPIRED':!actors[0]?.is_active||actors[0].role!=='ADMIN'?'DENIED':'CLAIMED';
  const token=outcome==='CLAIMED'?randomUUID():null;
  await tx.$executeRaw`UPDATE worker_control_requests SET status=${outcome},claim_token=${token}::uuid WHERE id=${id}::uuid`;
  await tx.$executeRaw`INSERT INTO worker_control_audit(request_id,event) VALUES (${id}::uuid,${outcome})`;
  return outcome==='CLAIMED'?{id,worker:row.worker,action:row.action,claimToken:token}:{id,status:outcome};
 });
}
/** Only the holder of the exact active claim can record an outcome. Never infer health. */
export async function finishWorkerRequest(db,{id,claimToken,outcome,mode}){
 if(!['development','competition'].includes(mode))throw Object.assign(Error('Worker control restricted'),{code:'MODE_RESTRICTED'});
 if(!UUID.test(id||'')||!UUID.test(claimToken||'')||!['SUCCEEDED','FAILED','UNKNOWN'].includes(outcome))throw Object.assign(Error('Invalid outcome'),{code:'INVALID_INPUT'});
 return db.$transaction(async tx=>{
  const rows=await tx.$queryRaw`UPDATE worker_control_requests SET status=${outcome},claim_token=NULL WHERE id=${id}::uuid AND status='CLAIMED' AND claim_token=${claimToken}::uuid RETURNING id`;
  if(!rows.length)return false;
  await tx.$executeRaw`INSERT INTO worker_control_audit(request_id,event) VALUES (${id}::uuid,${outcome})`;
  return true;
 });
}
