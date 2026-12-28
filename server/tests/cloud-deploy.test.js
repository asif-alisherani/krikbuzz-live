import test from 'node:test';
import assert from 'node:assert/strict';
import {rootCertificates} from 'node:tls';
import {readFileSync,existsSync} from 'node:fs';
import {cloudEnvironment} from '../src/deploy/cloud-env.js';

const cert=rootCertificates[0];
const env={
 DATABASE_URL:'postgres://test:p%40ss@db.example:123/defaultdb?sslmode=require',
 REDIS_URL:'rediss://default:password@cache.example:123',
 AIVEN_POSTGRES_CA_PEM:cert, AIVEN_VALKEY_CA_PEM:cert,
};
test('cloud environment enforces strict TLS, bounded pools, and continuous match defaults',()=>{
 const api=cloudEnvironment(env,'api'),workers=cloudEnvironment(env,'workers');
 try{
  const p=new URL(api.env.DATABASE_URL),pg=new URL(api.env.PG_DIRECT_DATABASE_URL);
  assert.equal(p.searchParams.get('sslaccept'),'strict');
  assert.equal(p.searchParams.get('sslmode'),'require');
  assert.equal(p.searchParams.get('connection_limit'),'4');
  assert.equal(new URL(workers.env.DATABASE_URL).searchParams.get('connection_limit'),'2');
  assert.equal(pg.searchParams.get('sslmode'),'verify-full');
  assert.equal(pg.searchParams.has('sslcert'),false);
  assert.equal(readFileSync(p.searchParams.get('sslcert'),'utf8'),cert.trim()+'\n');
  assert.equal(api.env.DEMO_TICK_MS,'2500');assert.equal(api.env.DEMO_MATCH_GAP_MS,'0');
  assert.equal(api.env.COMMENTARY_BATCH_SIZE,'5');
  assert.equal(api.env.NODE_ENV,'production');
  assert.equal(api.env.WORKER_COORDINATION,'required');
  assert.equal(api.env.AIVEN_POSTGRES_CA_PEM,undefined);
  assert.ok(existsSync(workers.env.NODE_EXTRA_CA_CERTS));
 }finally{api.cleanup();workers.cleanup()}
 assert.equal(existsSync(api.env.NODE_EXTRA_CA_CERTS),false);
});
test('cloud environment rejects missing CA, insecure Valkey, oversized pools and noncompliant ball cadence',()=>{
 for(const overrides of [
  {AIVEN_POSTGRES_CA_PEM:''},{AIVEN_VALKEY_CA_PEM:'not a certificate'},
  {REDIS_URL:'redis://default:password@cache.example:123'},
  {NODE_TLS_REJECT_UNAUTHORIZED:'0'},{DEMO_TICK_MS:'5000'},{DEMO_MATCH_GAP_MS:'60000'},
  {CLOUD_DB_POOL_LIMIT:'5'}
 ]) assert.throws(()=>cloudEnvironment({...env,...overrides},'workers'));
});
test('one-shot init does not require Redis',()=>{
 const configured=cloudEnvironment({DATABASE_URL:env.DATABASE_URL,AIVEN_POSTGRES_CA_PEM:cert},'init');
 configured.cleanup();
});

// The repository's backend CI test glob also covers the browser-side URL helper.
import '../../client/tests/websocket-url.test.mjs';

test('Aiven public TLS Valkey URI is normalized and does not require a private CA',()=>{
 const configured=cloudEnvironment({...env,REDIS_URL:'valkeys://default:password@cache.example:123',AIVEN_VALKEY_CA_PEM:''},'workers');
 try{assert.equal(configured.env.REDIS_URL,'rediss://default:password@cache.example:123');assert.notEqual(configured.env.NODE_TLS_REJECT_UNAUTHORIZED,'0');assert.ok(existsSync(configured.env.NODE_EXTRA_CA_CERTS))}finally{configured.cleanup()}
});

import {registerWinProbability} from '../src/matches/probability.js';
test('cloud disables expensive estimates by default, opt-in is explicit',()=>{
 for(const [value,wanted] of [[undefined,'false'],['true','true'],['false','false']]){const configured=cloudEnvironment({...env,WIN_PROBABILITY_ENABLED:value},'api');try{assert.equal(configured.env.WIN_PROBABILITY_ENABLED,wanted)}finally{configured.cleanup()}}
});
test('disabled estimate performs no snapshot transaction or simulation',async()=>{
 let handler,lookups=0;const app={get(path,fn){if(path==='/api/matches/:id/win-probability')handler=fn}};
 const db={match:{findUnique:async({where})=>{lookups++;return where.id==='demo'?{id:'demo'}:null}},$transaction(){throw Error('Must not start transaction')}};
 const fail=(res,status,code)=>{res.status=status;res.body={code}};
 registerWinProbability(app,{db,fail,enabled:false});
 for(const id of ['demo','missing']){const res={set(){},json(body){this.body=body}};await handler({params:{id}},res,e=>{throw e});if(id==='demo')assert.equal(res.body.available,false);else assert.equal(res.status,404)}
 assert.equal(lookups,2);
});
