import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import {PrismaClient} from '@prisma/client';
import {createApp} from '../src/app.js';
import {serviceMode} from '../src/admin/service-policy.js';
const url=process.env.TEST_POLICY_DATABASE_URL,secret='policy-integration-test-secret-at-least-32';
test('mode defaults to competition and production cannot opt into development',()=>{
 assert.equal(serviceMode({nodeEnv:'production',configured:'development'}),'competition');assert.equal(serviceMode({nodeEnv:'development',configured:'development'}),'development');assert.equal(serviceMode({nodeEnv:'development',configured:'typo'}),'competition');assert.equal(serviceMode({nodeEnv:'staging',configured:'development'}),'competition');
});
test('policy authorization, protected mode, version races, append-only audit and atomic failure',{skip:!url},async()=>{
 const db=new PrismaClient({datasources:{db:{url}}}),ids=[];let trigger=false;
 try{
  for(const role of ['ADMIN','FAN']){const u=await db.user.create({data:{email_normalized:`${randomUUID()}@example.invalid`,display_name:'Policy Test',password_hash:'test',role}});ids.push(u.id)}
  const [admin,fan]=ids,token=id=>'Bearer '+jwt.sign({},secret,{subject:id,issuer:'krikbuzz-live',audience:'krikbuzz-client'}),authLimiter=async()=>({allowed:true});
  const app=mode=>createApp({db,redis:{},jwtSecret:secret,authLimiter,servicePolicyMode:mode}),dev=app('development'),competition=app('competition'),path='/api/admin/service-policies/commentary',body={enabled:false,expectedVersion:0,reason:'Testing policy change'};
  assert.equal((await request(dev).put(path).send(body)).status,401);
  assert.equal((await request(dev).put(path).set('Authorization',token(fan)).send(body)).status,403);
  assert.equal((await request(competition).put(path).set('Authorization',token(admin)).send(body)).status,403);
  assert.equal((await request(dev).put('/api/admin/service-policies/unknown').set('Authorization',token(admin)).send(body)).status,400);
  assert.equal((await request(dev).put(path).set('Authorization',token(admin)).send({...body,reason:'x'})).status,400);
  let r=await request(dev).get('/api/admin/service-policies').set('Authorization',token(admin));assert.equal(r.status,200);assert.equal(r.headers['cache-control'],'no-store');assert.equal(r.body.appliedToWorkers,null);assert.equal(r.body.policies.length,7);assert.equal(r.body.policies.find(x=>x.service==='commentary').desiredEnabled,null);
  const outcomes=await Promise.all([request(dev).put(path).set('Authorization',token(admin)).send(body),request(dev).put(path).set('Authorization',token(admin)).send(body)]);assert.deepEqual(outcomes.map(x=>x.status).sort(),[200,409]);assert.equal(outcomes.find(x=>x.status===200).body.appliedToWorkers,null);
  const row=await db.servicePolicy.findUniqueOrThrow({where:{service_key:'commentary'}});assert.equal(row.version,1);assert.equal(row.desired_enabled,false);
  let events=await db.servicePolicyAudit.findMany({where:{actor_id:{in:ids}}});for(const outcome of ['DENIED_ROLE','DENIED_MODE','INVALID_INPUT','APPLIED','VERSION_CONFLICT'])assert.ok(events.some(e=>e.outcome===outcome),outcome);
  assert.equal((await request(dev).get('/api/admin/service-policy-audit').set('Authorization',token(fan))).status,403);assert.equal((await request(dev).get('/api/admin/service-policy-audit').set('Authorization',token(admin))).status,200);
  await assert.rejects(db.servicePolicyAudit.update({where:{id:events[0].id},data:{outcome:'APPLIED'}}));await assert.rejects(db.servicePolicyAudit.delete({where:{id:events[0].id}}));await assert.rejects(db.$executeRawUnsafe('TRUNCATE service_policy_audit'));
  // Simulate audit storage failure; policy update must roll back atomically.
  await db.$executeRawUnsafe("CREATE FUNCTION test_reject_policy_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test'; END $$");await db.$executeRawUnsafe('CREATE TRIGGER test_fail_audit BEFORE INSERT ON service_policy_audit FOR EACH ROW EXECUTE FUNCTION test_reject_policy_audit()');trigger=true;
  r=await request(dev).put(path).set('Authorization',token(admin)).send({enabled:true,expectedVersion:1,reason:'Testing audit failure'});assert.equal(r.status,503);const unchanged=await db.servicePolicy.findUniqueOrThrow({where:{service_key:'commentary'}});assert.equal(unchanged.version,1);assert.equal(unchanged.desired_enabled,false);
  await db.$executeRawUnsafe('DROP TRIGGER test_fail_audit ON service_policy_audit');await db.$executeRawUnsafe('DROP FUNCTION test_reject_policy_audit()');trigger=false;
  const limited=createApp({db,redis:{},jwtSecret:secret,authLimiter:async()=>({allowed:false,retryAfter:10}),servicePolicyMode:'development'});r=await request(limited).put(path).set('Authorization',token(admin)).send({...body,expectedVersion:1});assert.equal(r.status,429);assert.equal(r.headers['retry-after'],'10');assert.ok(await db.servicePolicyAudit.findFirst({where:{actor_id:admin,outcome:'RATE_LIMITED'}}));
  await db.user.update({where:{id:admin},data:{role:'FAN'}});r=await request(dev).put(path).set('Authorization',token(admin)).send({...body,expectedVersion:1});assert.equal(r.status,403);
 }finally{if(trigger){await db.$executeRawUnsafe('DROP TRIGGER IF EXISTS test_fail_audit ON service_policy_audit');await db.$executeRawUnsafe('DROP FUNCTION IF EXISTS test_reject_policy_audit()')}await db.user.deleteMany({where:{id:{in:ids}}});await db.$disconnect()}
});
