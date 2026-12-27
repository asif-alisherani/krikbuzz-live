/**
 * Draft local IPC transport. Not started or wired into the API by default.
 * Authentication here does not replace administrator authorization or leader fencing.
 */
import http from 'node:http';import fs from 'node:fs/promises';import path from 'node:path';import {timingSafeEqual} from 'node:crypto';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function requireConfig({socketPath,secret,nodeEnv,mode}){
 if(!['development','test','production'].includes(nodeEnv)||!['development','competition'].includes(mode))throw Error('Supervisor transport disabled');
 if(typeof socketPath!=='string'||!path.isAbsolute(socketPath)||Buffer.byteLength(socketPath)>100||path.basename(socketPath)!=='supervisor.sock')throw Error('Invalid socket path');
 if(typeof secret!=='string'||!/^[-_A-Za-z0-9]{43,128}$/.test(secret))throw Error('Invalid supervisor capability');
}
function authorized(actual,secret){const expected=Buffer.from(`Bearer ${secret}`),provided=Buffer.from(actual||'');return expected.length===provided.length&&timingSafeEqual(expected,provided)}
async function secureParent(socketPath){
 const parent=path.dirname(socketPath),info=await fs.lstat(parent);if(!info.isDirectory()||info.isSymbolicLink()||(info.mode&0o077)!==0||typeof process.getuid!=='function'||info.uid!==process.getuid()||await fs.realpath(parent)!==parent)throw Error('Supervisor directory must be private, owned and canonical');
 try{await fs.lstat(socketPath);throw Error('Socket path already exists')}catch(e){if(e.code!=='ENOENT')throw e}
}
export async function startSupervisorTransport({socketPath,secret,nodeEnv,mode,execute}){
 requireConfig({socketPath,secret,nodeEnv,mode});if(typeof execute!=='function')throw Error('Executor required');await secureParent(socketPath);
 const server=http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json');
  const reply=(status,body)=>{if(!res.writableEnded){res.writeHead(status);res.end(JSON.stringify(body))}};
  if(!authorized(req.headers.authorization,secret))return reply(401,{error:'unauthorized'});
  if(req.method!=='POST'||req.url!=='/requests')return reply(404,{error:'not found'});
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))return reply(415,{error:'unsupported content type'});
  let text='';try{for await(const chunk of req){text+=chunk;if(Buffer.byteLength(text)>1024)return reply(413,{error:'request too large'})}}catch{return reply(400,{error:'invalid request'})}
  let body;try{body=JSON.parse(text)}catch{return reply(400,{error:'invalid request'})}
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==2||!uuid.test(body.requestId||'')||!uuid.test(body.ownerId||''))return reply(400,{error:'invalid request'});
  try{const out=await execute(body.requestId,body.ownerId);const allowed=['NOT_CLAIMED','EXPIRED','DENIED','SUCCEEDED','UNKNOWN'];if(!out||!allowed.includes(out.status))throw Error('Unexpected outcome');return reply(200,{status:out.status,audit:out.audit==='RECORDED'?'RECORDED':out.audit==='UNCONFIRMED'?'UNCONFIRMED':undefined})}catch{return reply(503,{error:'supervisor unavailable'})}
 });
 server.requestTimeout=5000;server.headersTimeout=6000;server.maxConnections=32;
 try{await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(socketPath,resolve)});await fs.chmod(socketPath,0o600)}catch(e){await new Promise(resolve=>server.close(()=>resolve())).catch(()=>{});throw e}
 const info=await fs.lstat(socketPath);const inode=info.ino;
 return {close:async()=>{await new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()));try{const current=await fs.lstat(socketPath);if(current.isSocket()&&current.ino===inode)await fs.unlink(socketPath)}catch(e){if(e.code!=='ENOENT')throw e}}};
}
export async function sendSupervisorRequest({socketPath,secret,nodeEnv,mode,requestId,ownerId,timeoutMs=5000}){
 requireConfig({socketPath,secret,nodeEnv,mode});if(!uuid.test(requestId||'')||!uuid.test(ownerId||'')||!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>30000)throw Error('Invalid supervisor request');
 return new Promise((resolve,reject)=>{const req=http.request({socketPath,path:'/requests',method:'POST',headers:{Authorization:`Bearer ${secret}`,'Content-Type':'application/json'},timeout:timeoutMs},res=>{let data='';res.on('data',chunk=>{data+=chunk;if(data.length>1024)req.destroy(Error('Supervisor response too large'))});res.on('end',()=>{try{const parsed=JSON.parse(data);if(res.statusCode!==200)throw Error('Supervisor unavailable');resolve(parsed)}catch{reject(Error('Supervisor unavailable'))}})});req.on('timeout',()=>req.destroy(Error('Supervisor timeout; outcome unknown')));req.on('error',reject);req.end(JSON.stringify({requestId,ownerId}))});
}
