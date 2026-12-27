import express from 'express';
import sharp from 'sharp';
import {randomUUID} from 'node:crypto';
import {saveAvatarFile,readAvatarFile,deleteAvatarFiles} from './storage.js';

const MAX_INPUT=3*1024*1024,MAX_PIXELS=16000000,MAX_OUTPUT=150000;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const types={'image/jpeg':'jpeg','image/png':'png','image/webp':'webp'};
async function lockFan(tx,id){const rows=await tx.$queryRaw`SELECT is_active,role FROM users WHERE id=${id}::uuid FOR UPDATE`;if(!rows[0]?.is_active||rows[0].role!=='FAN'){const error=Error('Fan is no longer active');error.code='AVATAR_AUTH_CHANGED';throw error}}
function sniff(bytes){if(bytes.length>=3&&bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff)return 'jpeg';if(bytes.length>=8&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'png';if(bytes.length>=12&&bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP')return 'webp';return null}
export function registerAvatarRoutes(app,{db,requireFan,authLimiter,fail,storage='database'}){
 if(!['database','local','disabled'].includes(storage))throw Error('AVATAR_STORAGE must be database, local or disabled');
 let active=0;const raw=express.raw({type:Object.keys(types),limit:MAX_INPUT,inflate:false});
 const limit=async(req,res,next)=>{try{const out=await authLimiter(`avatar:${req.fan.id}`);if(!out.allowed){res.set('Retry-After',String(out.retryAfter));return fail(res,429,'RATE_LIMITED','Too many avatar changes. Try again later.')}next()}catch{return fail(res,503,'AVATAR_UNAVAILABLE','Avatar changes are temporarily unavailable.')}};
 app.put('/api/me/avatar',requireFan,limit,(req,res,next)=>{if(storage==='disabled')return fail(res,503,'AVATAR_DISABLED','Avatar changes are disabled.');const content=req.get('content-type')?.split(';')[0].trim().toLowerCase();if(!types[content])return fail(res,415,'INVALID_IMAGE','Upload a JPEG, PNG or WebP image.');next()},raw,async(req,res,next)=>{
  if(!Buffer.isBuffer(req.body)||!req.body.length)return fail(res,400,'INVALID_IMAGE','Choose a valid image.');const declared=types[req.get('content-type').split(';')[0].trim().toLowerCase()],format=sniff(req.body);if(format!==declared)return fail(res,415,'INVALID_IMAGE','Image contents must match the selected type.');
  if(active>=2){res.set('Retry-After','3');return fail(res,503,'AVATAR_BUSY','Avatar processing is busy. Try again shortly.');}active++;
  try{
   let output;try{const image=sharp(req.body,{limitInputPixels:MAX_PIXELS,failOn:'warning',animated:false});const metadata=await image.metadata();if(metadata.format!==format||!metadata.width||!metadata.height||(metadata.pages||1)!==1||metadata.width*metadata.height>MAX_PIXELS)throw Error('Unsupported image');output=await image.rotate().resize(192,192,{fit:'cover',position:'attention'}).webp({quality:82,effort:4}).toBuffer();if(!output.length||output.length>MAX_OUTPUT)throw Error('Image output exceeds size limit')}catch{return fail(res,400,'INVALID_IMAGE','Image could not be safely processed.')}
   const version=randomUUID(),avatarUrl=`/api/avatars/${req.fan.id}?v=${version}`;
   if(storage==='local'){saveAvatarFile(req.fan.id,version,output);await db.$transaction(async tx=>{await lockFan(tx,req.fan.id);await tx.user.update({where:{id:req.fan.id},data:{avatar_url:avatarUrl}})})}else await db.$transaction(async tx=>{await lockFan(tx,req.fan.id);await tx.fanAvatar.upsert({where:{user_id:req.fan.id},create:{user_id:req.fan.id,version,data:output},update:{version,data:output,updated_at:new Date()}});await tx.user.update({where:{id:req.fan.id},data:{avatar_url:avatarUrl}})});
   res.set('Cache-Control','no-store');res.json({avatarUrl});
  }catch(e){if(e.code==='AVATAR_AUTH_CHANGED')return fail(res,401,'UNAUTHORIZED','Invalid or expired session.');next(e)}finally{active--}
 });
 app.delete('/api/me/avatar',requireFan,limit,async(req,res,next)=>{try{await db.$transaction(async tx=>{await lockFan(tx,req.fan.id);await tx.fanAvatar.deleteMany({where:{user_id:req.fan.id}});await tx.user.update({where:{id:req.fan.id},data:{avatar_url:null}})});deleteAvatarFiles(req.fan.id);res.set('Cache-Control','no-store');res.json({avatarUrl:null})}catch(e){if(e.code==='AVATAR_AUTH_CHANGED')return fail(res,401,'UNAUTHORIZED','Invalid or expired session.');next(e)}});
 app.get('/api/avatars/:userId',async(req,res,next)=>{try{res.set('Cache-Control','no-store');const id=req.params.userId,version=req.query.v;if(!UUID.test(id)||version!==undefined&&(typeof version!=='string'||!UUID.test(version)))return fail(res,404,'NOT_FOUND','Avatar not found.');const file=readAvatarFile(id,version||null);if(file){res.set({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Type':'image/webp','Content-Disposition':'inline'});return res.send(file)}const rows=await db.$queryRaw`SELECT a.data,a.version FROM fan_avatars a JOIN users u ON u.id=a.user_id WHERE a.user_id=${id}::uuid AND u.is_active AND u.role='FAN'`;if(!rows.length||version&&rows[0].version!==version)return fail(res,404,'NOT_FOUND','Avatar not found.');res.set({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Type':'image/webp','Content-Disposition':'inline'});res.send(Buffer.from(rows[0].data))}catch(e){next(e)}});
}
