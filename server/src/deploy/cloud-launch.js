import {spawn} from 'node:child_process';
import {cloudEnvironment} from './cloud-env.js';
import {fileURLToPath} from 'node:url';
import {dirname,resolve} from 'node:path';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'../../..');
const role=process.argv[2]||process.env.CLOUD_ROLE;
const configured=cloudEnvironment(process.env,role);
let stopping=false,failed=false,killTimer;
const children=new Set();
function stop(failure=false) {
  failed||=failure;
  if(stopping)return;
  stopping=true;
  for(const child of children)child.kill('SIGTERM');
  killTimer=setTimeout(()=>{for(const child of children)child.kill('SIGKILL')},22000);
  killTimer.unref();
}
function start(args, name) {
  return new Promise(resolveExit=>{
    const child=spawn(process.execPath,args,{cwd:root,env:configured.env,stdio:'inherit'});
    children.add(child);
    console.log('[cloud] starting '+name);
    child.once('error',()=>{children.delete(child);stop(true);resolveExit(1)});
    child.once('exit',(code,signal)=>{
      children.delete(child);
      const success=code===0&&!signal;
      if(!stopping&&(!success||role==='workers'||role==='api'))stop(true);
      resolveExit(success?0:1);
    });
  });
}
process.once('SIGTERM',()=>stop());process.once('SIGINT',()=>stop());
try {
  if(role==='api')await start(['server/src/index.js'],'api');
  if(role==='workers')await Promise.all([
    start(['server/src/simulator/index.js'],'simulator'),
    start(['server/src/outbox/index.js'],'outbox'),
    start(['server/src/ai/worker.js'],'ai')
  ]);
  if(role==='init') {
    const steps=[
      ['server/src/deploy/check-migrations.js'],
      ['node_modules/prisma/build/index.js','migrate','deploy','--schema','server/prisma/schema.prisma'],
      ['node_modules/prisma/build/index.js','db','execute','--schema','server/prisma/schema.prisma','--file','server/sql/demo_seed.sql'],
      ['server/src/fixtures/seed-fictional-pool.js']
    ];
    for(const step of steps){if(stopping||await start(step,step[0])){failed=true;break}}
  }
  if(role==='admin')await start(['server/src/admin/create-admin.js'],'admin creation');
}finally{
  clearTimeout(killTimer);
  configured.cleanup();
}
if(failed)process.exitCode=1;
