import {X509Certificate} from 'node:crypto';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

function checkedPem(value,label) {
  const text=(value||'').replace(/\\n/g,'\n').trim();
  const certs=text.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g);
  if (!certs?.length || text.replace(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g,'').trim()) throw Error(label+' must contain certificate PEM data only');
  for(const cert of certs) new X509Certificate(cert);
  return certs.join('\n')+'\n';
}
function integer(value,fallback,min,max,name) {
  const n=Number(value??fallback);
  if(!Number.isSafeInteger(n)||n<min||n>max)throw Error('Invalid '+name);
  return n;
}
function strictUrl(raw,protocols,label) {
  let url;
  try {url=new URL(raw)}catch {throw Error(label+' must be a valid service URI')}
  if(!protocols.includes(url.protocol)||!url.hostname||!url.password||url.hash)throw Error(label+' must use the secure service URI and include credentials');
  return url;
}
export function cloudEnvironment(env,role) {
  if(!['api','workers','init','admin'].includes(role))throw Error('CLOUD_ROLE must be api, workers, init or admin');
  if(env.NODE_TLS_REJECT_UNAUTHORIZED==='0')throw Error('Refusing insecure TLS configuration');
  const pg=strictUrl(env.DATABASE_URL,['postgres:','postgresql:'],'DATABASE_URL');
  const pgPem=checkedPem(env.AIVEN_POSTGRES_CA_PEM,'AIVEN_POSTGRES_CA_PEM');
  const runtime=['api','workers'].includes(role);
  const redis=runtime?strictUrl(env.REDIS_URL,['rediss:','valkeys:'],'REDIS_URL'):null;
  if(redis)redis.protocol='rediss:'; // node-redis accepts rediss, Aiven displays valkeys.
  // New Aiven Valkey services use public certificates; older ones need the project CA.
  // With no custom CA, Node's built-in roots still verify TLS.
  const redisPem=runtime&&env.AIVEN_VALKEY_CA_PEM?.trim()?checkedPem(env.AIVEN_VALKEY_CA_PEM,'AIVEN_VALKEY_CA_PEM'):'';
  const pool=integer(env.CLOUD_DB_POOL_LIMIT,role==='api'?4:2,1,role==='api'?4:2,'CLOUD_DB_POOL_LIMIT');
  const tick=integer(env.DEMO_TICK_MS,2500,1000,2750,'DEMO_TICK_MS');
  const gap=integer(env.DEMO_MATCH_GAP_MS,0,0,0,'DEMO_MATCH_GAP_MS');
  const batch=integer(env.COMMENTARY_BATCH_SIZE,5,1,10,'COMMENTARY_BATCH_SIZE');
  const wait=integer(env.COMMENTARY_BATCH_WAIT_MS,12500,0,18000,'COMMENTARY_BATCH_WAIT_MS');
  const dir=mkdtempSync(join(tmpdir(),'krikbuzz-tls-'));
  try {
    const pgPath=join(dir,'postgres-ca.pem'),caPath=join(dir,'network-ca.pem');
    writeFileSync(pgPath,pgPem,{mode:0o600});writeFileSync(caPath,pgPem+redisPem,{mode:0o600});
    // node-postgres uses verify-full + NODE_EXTRA_CA_CERTS; Prisma uses its own certificate option.
    const direct=new URL(pg);
    for(const k of ['sslmode','sslrootcert','sslcert','sslkey','sslidentity','sslpassword','sslaccept','uselibpqcompat','connection_limit','pool_timeout','pgbouncer','host','options'])direct.searchParams.delete(k);
    direct.searchParams.set('sslmode','verify-full');
    const prisma=new URL(direct);
    prisma.searchParams.set('sslmode','require');
    prisma.searchParams.set('sslaccept','strict');
    prisma.searchParams.set('sslcert',pgPath);
    prisma.searchParams.set('connection_limit',String(pool));
    prisma.searchParams.set('pool_timeout','10');
    const result={...env,NODE_ENV:'production',SERVICE_OPERATING_MODE:'competition',DATABASE_URL:prisma.href,PG_DIRECT_DATABASE_URL:direct.href,NODE_EXTRA_CA_CERTS:caPath,
      DEMO_TICK_MS:String(tick),DEMO_MATCH_GAP_MS:String(gap),FICTIONAL_FIXTURES_ENABLED:'true',COMMENTARY_BATCH_SIZE:String(batch),COMMENTARY_BATCH_WAIT_MS:String(wait),
      SUPERVISOR_CLIENT_ENABLED:'false',SUPERVISOR_RECOVERY_ENABLED:'false',WORKER_COORDINATION:'required',
      RETENTION_DELETE_ENABLED:'false',VISUAL_SIMULATION_ENABLED:'false',WIN_PROBABILITY_ENABLED:env.WIN_PROBABILITY_ENABLED==='true'?'true':'false'};
    if(redis)result.REDIS_URL=redis.href;
    // The child process no longer needs raw PEM text in its environment.
    delete result.AIVEN_POSTGRES_CA_PEM;delete result.AIVEN_VALKEY_CA_PEM;
    return {env:result,cleanup:()=>rmSync(dir,{recursive:true,force:true})};
  }catch(e){rmSync(dir,{recursive:true,force:true});throw e}
}
