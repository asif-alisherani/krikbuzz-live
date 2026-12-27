import {test} from 'node:test';import assert from 'node:assert/strict';import {assertSameDatabase} from '../src/supervisor/database-target.js';
const a=process.env.TEST_DB_TARGET_A_URL,b=process.env.TEST_DB_TARGET_B_URL;
test('separate supervisor database identities reject different actual databases',{skip:!a||!b,timeout:15000},async()=>{for(const url of [a,b]){const u=new URL(url);assert.ok(['localhost','127.0.0.1','::1'].includes(u.hostname)&&/^(krikbuzz_db_target|kb_adminb6_dbtarget)/.test(u.pathname.slice(1)))}await assertSameDatabase(a,a);await assert.rejects(assertSameDatabase(a,b),/could not be verified/);await assert.rejects(assertSameDatabase(a,''),/required/)});

test('target check accepts genuinely distinct login roles on the same disposable database',{skip:!a||!b,timeout:30000},async()=>{
 const {default:pg}=await import('pg');const {randomBytes}=await import('node:crypto');
 const original=new URL(a);assert.ok(['localhost','127.0.0.1','::1'].includes(original.hostname)&&/^(krikbuzz_db_target|kb_adminb6_dbtarget)/.test(original.pathname.slice(1)));
 const token=randomBytes(8).toString('hex'),roles=[`kb_target_a_${token}`,`kb_target_b_${token}`],passwords=[randomBytes(24).toString('hex'),randomBytes(24).toString('hex')];
 const admin=new pg.Client({connectionString:a,connectionTimeoutMillis:5000});let connected=false;const created=[];
 try{
  await admin.connect();connected=true;
  for(let i=0;i<2;i++){await admin.query(`CREATE ROLE "${roles[i]}" LOGIN PASSWORD '${passwords[i]}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`);created.push(roles[i])}
  const urls=roles.map((role,i)=>{const u=new URL(a);u.username=role;u.password=passwords[i];return u.toString()});
  const clients=urls.map(connectionString=>new pg.Client({connectionString,connectionTimeoutMillis:5000}));
  try{await Promise.all(clients.map(c=>c.connect()));const names=await Promise.all(clients.map(c=>c.query('SELECT current_user AS name')));assert.deepEqual(names.map(x=>x.rows[0].name),roles)}finally{await Promise.all(clients.map(c=>c.end().catch(()=>{})))}
  await assertSameDatabase(urls[0],urls[1]);await assert.rejects(assertSameDatabase(urls[0],b),/could not be verified/);
 }finally{
  if(connected){for(const role of created)await admin.query(`DROP ROLE IF EXISTS "${role}"`);await admin.end()}
 }
});
