import {validPushSubscription,validPushEndpoint} from './validation.js';
export function registerPushRoutes(app,{db,requireFan,limitAuth,publicKey}){
 const fail=(res,status,code,message)=>res.status(status).json({error:{code,message}});
 app.get('/api/push/config',(_req,res)=>res.json({enabled:!!publicKey,publicKey:publicKey||null}));
 app.get('/api/push/status',requireFan,async(req,res,next)=>{try{const p=await db.userPreference.findUnique({where:{user_id:req.fan.id},select:{wicket_notifications:true,result_push_enabled:true,prediction_push_enabled:true}});res.set('Cache-Control','no-store');res.json({wicketsEnabled:p?.wicket_notifications??false,resultsEnabled:p?.result_push_enabled??false,predictionOpportunitiesEnabled:p?.prediction_push_enabled??false})}catch(e){next(e)}});
 app.post('/api/push/subscriptions',requireFan,limitAuth,async(req,res,next)=>{try{
  if(!publicKey)return fail(res,503,'PUSH_UNAVAILABLE','Push notifications are not configured.');
  if(!validPushSubscription(req.body))return fail(res,400,'INVALID_SUBSCRIPTION','Invalid or unsupported push subscription.');
  const data=req.body;const result=await db.$transaction(async tx=>{
   await tx.$queryRaw`SELECT id FROM users WHERE id=${req.fan.id}::uuid FOR UPDATE`;
   const existing=await tx.pushSubscription.findUnique({where:{endpoint:data.endpoint}});
   if(existing&&existing.user_id!==req.fan.id)return 'owned';
   if(!existing&&await tx.pushSubscription.count({where:{user_id:req.fan.id}})>=10)return 'limit';
   const fields={p256dh:data.keys.p256dh,auth_secret:data.keys.auth,expiration_at:data.expirationTime?new Date(data.expirationTime):null,updated_at:new Date()};
   if(existing)await tx.pushSubscription.update({where:{id:existing.id},data:fields});else await tx.pushSubscription.create({data:{user_id:req.fan.id,endpoint:data.endpoint,...fields}});
   await tx.userPreference.upsert({where:{user_id:req.fan.id},create:{user_id:req.fan.id,wicket_notifications:true},update:{wicket_notifications:true,updated_at:new Date()}});return 'ok';
  });
  if(result==='owned')return fail(res,409,'SUBSCRIPTION_IN_USE','This browser subscription belongs to another account. Remove it from that account first.');
  if(result==='limit')return fail(res,429,'SUBSCRIPTION_LIMIT','This account has reached the device limit.');
  return res.status(201).json({enabled:true});
 }catch(e){if(e.code==='P2002')return fail(res,409,'SUBSCRIPTION_IN_USE','Subscription already in use.');console.error('Push registration failed');return fail(res,500,'PUSH_UNAVAILABLE','Unable to save the subscription.')}});
 app.delete('/api/push/subscriptions',requireFan,limitAuth,async(req,res,next)=>{try{if(!req.body||Object.keys(req.body).length!==1||!validPushEndpoint(req.body.endpoint))return fail(res,400,'INVALID_SUBSCRIPTION','Invalid subscription.');await db.pushSubscription.deleteMany({where:{user_id:req.fan.id,endpoint:req.body.endpoint}});res.json({removed:true})}catch(e){next(e)}});
 app.put('/api/push/preferences',requireFan,limitAuth,async(req,res,next)=>{try{
  const keys=Object.keys(req.body||{});if(keys.length!==1||!['wicketsEnabled','resultsEnabled','predictionOpportunitiesEnabled'].includes(keys[0])||typeof req.body[keys[0]]!=='boolean')return fail(res,400,'INVALID_INPUT','Provide one supported preference as a boolean.');
  if(keys[0]==='wicketsEnabled'){await db.userPreference.upsert({where:{user_id:req.fan.id},create:{user_id:req.fan.id,wicket_notifications:req.body.wicketsEnabled},update:{wicket_notifications:req.body.wicketsEnabled,updated_at:new Date()}});res.set('Cache-Control','no-store');return res.json({wicketsEnabled:req.body.wicketsEnabled})}
  if(keys[0]==='predictionOpportunitiesEnabled'){const enabled=req.body.predictionOpportunitiesEnabled;await db.$executeRaw`INSERT INTO user_preferences(user_id,prediction_push_enabled,prediction_push_enabled_at) VALUES(${req.fan.id}::uuid,${enabled},CASE WHEN ${enabled} THEN clock_timestamp() ELSE NULL END) ON CONFLICT(user_id) DO UPDATE SET prediction_push_enabled=${enabled},prediction_push_enabled_at=CASE WHEN NOT ${enabled} THEN NULL WHEN user_preferences.prediction_push_enabled THEN user_preferences.prediction_push_enabled_at ELSE clock_timestamp() END,updated_at=clock_timestamp()`;res.set('Cache-Control','no-store');return res.json({predictionOpportunitiesEnabled:enabled})}
  const enabled=req.body.resultsEnabled;await db.$executeRaw`INSERT INTO user_preferences(user_id,result_push_enabled,result_push_enabled_at) VALUES(${req.fan.id}::uuid,${enabled},CASE WHEN ${enabled} THEN clock_timestamp() ELSE NULL END) ON CONFLICT(user_id) DO UPDATE SET result_push_enabled=${enabled},result_push_enabled_at=CASE WHEN NOT ${enabled} THEN NULL WHEN user_preferences.result_push_enabled THEN user_preferences.result_push_enabled_at ELSE clock_timestamp() END,updated_at=clock_timestamp()`;
  res.set('Cache-Control','no-store');res.json({resultsEnabled:enabled});
 }catch(e){next(e)}});
}
