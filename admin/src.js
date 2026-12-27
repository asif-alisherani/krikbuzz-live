import './style.css';
import {adminHi} from './hi.js';
import {errorsHi} from '../client/src/errors-hi.js';
import {installHindiValidation} from '../client/src/validation-hi.js';
let language;try{language=localStorage.getItem('krikbuzz-language')==='hi'?'hi':'en'}catch{language='en'}
const tr=text=>language==='hi'&&typeof text==='string'?(Object.hasOwn(adminHi,text)?adminHi[text]:Object.hasOwn(errorsHi,text)?errorsHi[text]:text):text;
document.documentElement.lang=language;let removeHindiValidation=language==='hi'?installHindiValidation(document):null;
const root=document.querySelector('#app');let token=null,controller=null,currentUserId=null;
const element=(tag,text,className)=>{const e=document.createElement(tag);if(text!=null)e.textContent=tr(text);if(className)e.className=className;return e};
function clear(){root.replaceChildren()}
function languageButton(){const button=element('button',language==='hi'?'English':'हिन्दी','secondary');button.type='button';button.setAttribute('aria-label','Change language / भाषा बदलें');button.addEventListener('click',()=>{removeHindiValidation?.();language=language==='hi'?'en':'hi';document.documentElement.lang=language;removeHindiValidation=language==='hi'?installHindiValidation(document):null;try{localStorage.setItem('krikbuzz-language',language)}catch{}if(token)void dashboard();else login()});return button}

function login(message=''){
 token=null;currentUserId=null;controller?.abort();clear();const main=element('main',null,'login'),box=element('section',null,'panel'),h=element('h1','Krikbuzz Admin'),intro=element('p','Separate administrator sign-in.','muted'),form=element('form'),error=element('p',message,'error');error.setAttribute('role','alert');
 function field(label,type,autocomplete){const l=element('label',label),i=element('input');i.type=type;i.required=true;i.autocomplete=autocomplete;l.append(i);form.append(l);return i}
 const email=field('Email address','email','username'),password=field('Password','password','current-password'),button=element('button','Sign in');button.type='submit';form.append(button,error);box.append(languageButton(),h,intro,form);main.append(box);root.append(main);
 form.addEventListener('submit',async event=>{event.preventDefault();button.disabled=true;form.setAttribute('aria-busy','true');button.textContent=language==='hi'?'साइन इन हो रहा है…':'Signing in…';error.textContent='';try{const r=await fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:email.value,password:password.value}),cache:'no-store'});const data=await r.json();if(!r.ok)throw Error(data.error?.message||'Sign-in failed.');if(data.user?.role!=='ADMIN'||!data.token)throw Error('Administrator access required.');token=data.token;currentUserId=data.user?.id||null;password.value='';await dashboard()}catch(e){error.textContent=tr(e instanceof TypeError||e instanceof SyntaxError?'Sign-in unavailable.':e.message||'Sign-in unavailable.')}finally{form.removeAttribute('aria-busy');button.textContent=tr('Sign in');button.disabled=false}})
}
async function dashboard(){
 controller?.abort();controller=new AbortController();const signal=controller.signal;clear();
 const main=element('main'),bar=element('div',null,'bar'),title=element('h1','Service management'),actions=element('div'),refresh=element('button','Refresh','secondary'),logout=element('button','Sign out','secondary'),notice=element('p','Development mode permits simulator pause/resume and independent AI policy requests. Competition mode protects mandatory services.','banner'),status=element('p','Loading services…','muted'),cards=element('section',null,'grid'),match=element('section',null,'panel'),policy=element('section',null,'panel'),audit=element('section',null,'panel'),workers=element('section',null,'panel'),reports=element('section',null,'panel'),fixtureModePanel=element('section',null,'panel'),calibrationPanel=element('section',null,'panel'),aiHealthPanel=element('section',null,'panel'),userPanel=element('section',null,'panel'),opsPanel=element('section',null,'panel');
 status.setAttribute('role','status');status.tabIndex=-1;cards.setAttribute('aria-label',tr('Services'));actions.append(languageButton(),document.createTextNode(' '),refresh,document.createTextNode(' '),logout);bar.append(title,actions);main.append(bar,notice);if(language==='hi')main.append(element('p','कुछ गतिशील स्थिति, ऑडिट और उपयोगकर्ता सामग्री मूल भाषा में दिख सकती है।','muted'));main.append(status,cards,match,policy,audit,workers,reports,fixtureModePanel,calibrationPanel,aiHealthPanel,userPanel,opsPanel);root.append(main);
 logout.addEventListener('click',()=>login('Signed out.'));refresh.addEventListener('click',()=>void load());

 let reportsFilterValue='ALL';
 async function loadReports(){
  reports.replaceChildren(element('h2','Fan reports'),element('p','Loading reports…','muted'));
  try{
   const url=reportsFilterValue&&reportsFilterValue!=='ALL'?`/api/admin/reports?status=${encodeURIComponent(reportsFilterValue)}`:'/api/admin/reports';
   const r=await fetch(url,{headers:{Authorization:`Bearer ${token}`},cache:'no-store',signal});
   if(r.status===401||r.status===403){login('Session expired or administrator access was revoked.');return}
   if(!r.ok)throw Error();
   const data=await r.json();
   reports.replaceChildren(element('h2','Fan reports'),element('p','Report status changes are audited.','muted'));
   const controls=element('div'),flabel=element('label','Status filter'),fsel=element('select');fsel.setAttribute('aria-label',tr('Status filter'));
   for(const [v,t] of [['ALL','All'],['OPEN','Open'],['REVIEWED','Reviewed'],['ACTIONED','Actioned'],['DISMISSED','Dismissed']]){const o=element('option',t);o.value=v;fsel.append(o)}
   fsel.value=reportsFilterValue;
   fsel.addEventListener('change',()=>{reportsFilterValue=fsel.value;void loadReports()});
   flabel.append(fsel);controls.append(flabel);reports.append(controls);
   const msg=element('p','','muted');msg.setAttribute('role','status');reports.append(msg);
   if(!Array.isArray(data.reports)||!data.reports.length){reports.append(element('p','No reports match this filter.','muted'));return}
   const list=element('ol');
   for(const report of data.reports){
    const li=element('li');
    li.append(element('p',language==='hi'?`${report.createdAt||'अज्ञात समय'} · ${report.reason} · ${report.status} · रिपोर्टर ${report.reporterName||'अज्ञात'} → रिपोर्ट किए गए उपयोगकर्ता ${report.targetName||'अज्ञात'}`:`${report.createdAt||'Unknown time'} · ${report.reason} · ${report.status} · Reporter ${report.reporterName||'unknown'} → Reported user ${report.targetName||'unknown'}`));
    li.append(element('p',language==='hi'?`विवरण: ${report.details||'दर्ज नहीं'}; संदेश: ${report.chatMessageId||'—'}`:`Details: ${report.details||'not recorded'}; message: ${report.chatMessageId||'—'}`,'muted'));
    const row=element('div');
    for(const [next,label] of [['REVIEWED','Mark reviewed'],['ACTIONED','Mark actioned'],['DISMISSED','Dismiss']]){
     const b=element('button',label,'secondary');b.type='button';b.disabled=report.status===next;
     b.addEventListener('click',async()=>{
      if(!window.confirm(language==='hi'?`रिपोर्ट की स्थिति ${next} में बदलें?`:`Change report status to ${next}?`))return;
      b.disabled=true;msg.textContent=tr('Saving…');
      try{const pr=await fetch(`/api/admin/reports/${report.id}`,{method:'PATCH',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({status:next}),cache:'no-store',signal});
       if(pr.status===401){login('Session expired.');return}
       const result=await pr.json();if(!pr.ok)throw Error(result.error?.message||'Request failed.');
       msg.textContent=tr('Report updated.');await loadReports();
      }catch(e){if(e.name!=='AbortError')msg.textContent=tr(e.message||'Request failed.');b.disabled=false}
     });
     row.append(b,document.createTextNode(' '));
    }
    li.append(row);list.append(li);
   }
   reports.append(list);
  }catch(e){if(e.name==='AbortError')return;reports.replaceChildren(element('h2','Fan reports'),element('p','Report queue is unavailable.','error'))}
 }
 async function loadFixtureMode(){
  fixtureModePanel.replaceChildren(element('h2','Fixture mode'),element('p','Loading fixture mode…','muted'));
  try{
   const r=await fetch('/api/admin/fixtures/mode',{headers:{Authorization:`Bearer ${token}`},cache:'no-store',signal});
   if(r.status===401||r.status===403){login('Session expired or administrator access was revoked.');return}
   if(!r.ok)throw Error();
   const data=await r.json();
   fixtureModePanel.replaceChildren(element('h2','Fixture mode'));
   fixtureModePanel.append(element('p',language==='hi'?`वर्तमान मोड: ${data.mode} (स्रोत: ${data.source})`:`Current mode: ${data.mode} (source: ${data.source})`));
   fixtureModePanel.append(element('p','Changes apply from the next match cycle. The fictional pool stays seeded either way.','muted'));
   const msg=element('p','','muted');msg.setAttribute('role','status');
   const row=element('div');
   const useFictional=element('button','Use fictional fixtures');useFictional.type='button';useFictional.disabled=Boolean(data.fictionalEnabled);
   const useStandard=element('button','Switch back to standard fixtures','secondary');useStandard.type='button';useStandard.disabled=!data.fictionalEnabled;
   const apply=async(fictionalEnabled)=>{
    const reason=window.prompt(tr('Reason (5–200 characters)'));
    if(reason==null)return;
    if(reason.trim().length<5||reason.trim().length>200){msg.textContent=tr('Provide a valid fixture mode.');return}
    if(!window.confirm(fictionalEnabled?tr('Use fictional fixtures from the next cycle?'):tr('Switch back to standard fixtures from the next cycle?')))return;
    useFictional.disabled=true;useStandard.disabled=true;msg.textContent=tr('Saving…');
    try{const pr=await fetch('/api/admin/fixtures/mode',{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({fictionalEnabled,reason:reason.trim()}),cache:'no-store',signal});
     if(pr.status===401){login('Session expired.');return}
     const result=await pr.json();if(!pr.ok)throw Error(result.error?.message||'Request failed.');
     msg.textContent=tr('Fixture mode updated.');await loadFixtureMode();
    }catch(e){if(e.name!=='AbortError')msg.textContent=tr(e.message||'Request failed.');useFictional.disabled=Boolean(data.fictionalEnabled);useStandard.disabled=!data.fictionalEnabled}
   };
   useFictional.addEventListener('click',()=>void apply(true));
   useStandard.addEventListener('click',()=>void apply(false));
   row.append(useFictional,document.createTextNode(' '),useStandard);
   fixtureModePanel.append(row,msg);
  }catch(e){if(e.name==='AbortError')return;fixtureModePanel.replaceChildren(element('h2','Fixture mode'),element('p','Fixture mode is unavailable.','error'))}
 }
 async function loadCalibration(){
  calibrationPanel.replaceChildren(element('h2','Win-probability calibration'),element('p','Loading calibration…','muted'));
  try{
   const r=await fetch('/api/admin/win-probability/calibration',{headers:{Authorization:`Bearer ${token}`},cache:'no-store',signal});
   if(r.status===401||r.status===403){login('Session expired or administrator access was revoked.');return}
   if(!r.ok)throw Error();
   const data=await r.json();
   calibrationPanel.replaceChildren(element('h2','Win-probability calibration'));
   if(!data.calibration){
    calibrationPanel.append(element('p','No calibration fitted yet — the raw Monte Carlo model is serving.','muted'));
   }else{
    const c=data.calibration,dl=element('dl');
    for(const [key,value] of [['Scale (a)',c.a],['Shift (b)',c.b],['Sample size',c.sampleSize],['Fitted at',c.createdAt]])dl.append(element('dt',key),element('dd',value==null?'Unknown':String(value)));
    calibrationPanel.append(dl);
    if(Array.isArray(data.buckets)&&data.buckets.length){
     const table=element('table'),head=element('tr');
     for(const label of ['Predicted range','Reports','Mean predicted','Observed win rate'])head.append(element('th',label));
     table.append(head);
     for(const bucket of data.buckets){const row=element('tr');row.append(element('td',bucket.range),element('td',String(bucket.n)),element('td',bucket.meanPredicted==null?'Unknown':String(bucket.meanPredicted)),element('td',bucket.observedRate==null?'Unknown':String(bucket.observedRate)));table.append(row)}
     calibrationPanel.append(table);
    }
   }
   const form=element('form'),label=element('label','Completed cycles to replay (1–200)'),input=element('input');
   input.type='number';input.min='1';input.max='200';input.placeholder='50';label.append(input);
   const submit=element('button','Run calibration');submit.type='submit';
   const msg=element('p','','muted');msg.setAttribute('role','status');
   form.append(label,submit,msg);calibrationPanel.append(form);
   form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(!window.confirm(tr('Run calibration now? This replays recorded matches and can take a few seconds.')))return;
    const maxCycles=input.value?Number(input.value):undefined;
    submit.disabled=true;msg.textContent=tr('Calibration running…');
    try{const pr=await fetch('/api/admin/win-probability/calibrate',{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify(maxCycles?{maxCycles}:{}),cache:'no-store',signal});
     if(pr.status===401){login('Session expired.');return}
     const result=await pr.json();if(!pr.ok)throw Error(result.error?.message||'Request failed.');
     msg.textContent=language==='hi'?`कैलिब्रेशन तैयार: ECE ${result.expectedCalibrationErrorBefore} → ${result.expectedCalibrationErrorAfter}; नमूना ${result.calibration.sampleSize}`:`Calibration fitted: ECE ${result.expectedCalibrationErrorBefore} → ${result.expectedCalibrationErrorAfter}; sample ${result.calibration.sampleSize}`;
     await loadCalibration();
    }catch(e){if(e.name!=='AbortError')msg.textContent=tr(e.message||'Request failed.')}finally{submit.disabled=false}
   });
  }catch(e){if(e.name==='AbortError')return;calibrationPanel.replaceChildren(element('h2','Win-probability calibration'),element('p','Calibration status is unavailable.','error'))}
 }
 async function loadAiHealth(check=false){
  const render=(button,out)=>{const row=element('div');row.append(button);aiHealthPanel.append(row,out)};
  if(!check){
   aiHealthPanel.replaceChildren(element('h2','AI provider health'),element('p','Not checked yet this session.','muted'));
   const button=element('button','Check provider','secondary');button.type='button';
   button.addEventListener('click',()=>void loadAiHealth(true));
   render(button,element('div'));
   return;
  }
  aiHealthPanel.replaceChildren(element('h2','AI provider health'),element('p','Checking provider…','muted'));
  try{
   const r=await fetch('/api/admin/ai/health',{headers:{Authorization:`Bearer ${token}`},cache:'no-store',signal});
   if(r.status===401||r.status===403){login('Session expired or administrator access was revoked.');return}
   if(!r.ok)throw Error();
   const data=await r.json();
   aiHealthPanel.dataset.checked='1';
   aiHealthPanel.replaceChildren(element('h2','AI provider health'));
   aiHealthPanel.append(element('p',String(data.status||'unknown').toUpperCase(),`state ${['ok','degraded','not_configured'].includes(data.status)?data.status:'unknown'}`));
   const dl=element('dl');
   for(const [key,value] of [['Provider',data.provider],['Model',data.model],['Latency ms',data.latencyMs],['Checked at',data.checkedAt],['Error',data.error]])dl.append(element('dt',key),element('dd',value==null?'Unknown':String(value)));
   aiHealthPanel.append(dl);
   const button=element('button','Check provider','secondary');button.type='button';
   button.addEventListener('click',()=>void loadAiHealth(true));
   render(button,element('div'));
  }catch(e){if(e.name==='AbortError')return;aiHealthPanel.replaceChildren(element('h2','AI provider health'),element('p','Provider health check failed.','error'));const button=element('button','Check provider','secondary');button.type='button';button.addEventListener('click',()=>void loadAiHealth(true));render(button,element('div'))}
 }

 let userRows=[],userNextCursor=null,userSearchValue='',userRoleFilterValue='ALL',userStatusFilterValue='ALL',userOpenId=null,userDetail=null;
 const askReason=()=>{const r=window.prompt(tr('Reason (5–200 characters)'));return r==null?null:r.trim()};
 async function loadUsers(append=false){
  if(!append)userPanel.replaceChildren(element('h2','User management'),element('p','Loading users…','muted'));
  try{
   const params=new URLSearchParams({limit:'20'});
   if(userRoleFilterValue!=='ALL')params.set('role',userRoleFilterValue);
   if(userStatusFilterValue!=='ALL')params.set('status',userStatusFilterValue);
   if(userSearchValue)params.set('search',userSearchValue);
   if(append&&userNextCursor)params.set('cursor',userNextCursor);
   const r=await fetch(`/api/admin/users?${params}`,{headers:{Authorization:`Bearer ${token}`},cache:'no-store',signal});
   if(r.status===401||r.status===403){login('Session expired or administrator access was revoked.');return}
   if(!r.ok)throw Error();
   const data=await r.json();
   userRows=append?[...userRows,...(data.users||[])]:[...(data.users||[])];
   userNextCursor=data.nextCursor||null;
   renderUsers();
  }catch(e){if(e.name==='AbortError')return;userPanel.replaceChildren(element('h2','User management'),element('p','User management is unavailable.','error'))}
 }
 function renderUsers(){
  userPanel.replaceChildren(element('h2','User management'),element('p','Users are shown by account ID order. Use search or filters to narrow the list.','muted'));
  const controls=element('div');
  const slabel=element('label','Search users'),sinput=element('input');sinput.type='search';sinput.value=userSearchValue;sinput.maxLength=100;
  sinput.addEventListener('change',()=>{userSearchValue=sinput.value.trim();userRows=[];userNextCursor=null;userOpenId=null;userDetail=null;void loadUsers()});
  slabel.append(sinput);
  const rlabel=element('label','Role filter'),rsel=element('select');rsel.setAttribute('aria-label',tr('Role filter'));
  for(const [v,t] of [['ALL','All'],['FAN','Fans'],['ADMIN','Administrators']]){const o=element('option',t);o.value=v;rsel.append(o)}
  rsel.value=userRoleFilterValue;
  rsel.addEventListener('change',()=>{userRoleFilterValue=rsel.value;userRows=[];userNextCursor=null;userOpenId=null;userDetail=null;void loadUsers()});
  rlabel.append(rsel);
  const tlabel=element('label','Status'),tsel=element('select');tsel.setAttribute('aria-label',tr('Status'));
  for(const [v,t] of [['ALL','All'],['true','Active'],['false','Inactive']]){const o=element('option',t);o.value=v;tsel.append(o)}
  tsel.value=userStatusFilterValue;
  tsel.addEventListener('change',()=>{userStatusFilterValue=tsel.value;userRows=[];userNextCursor=null;userOpenId=null;userDetail=null;void loadUsers()});
  tlabel.append(tsel);controls.append(slabel,rlabel,tlabel);userPanel.append(controls);
  const msg=element('p','','muted');msg.setAttribute('role','status');userPanel.append(msg);
  if(!userRows.length){userPanel.append(element('p','No users match these filters.','muted'));return}
  const list=element('ol');
  for(const user of userRows){
   const self=Boolean(currentUserId&&user.id===currentUserId);
   const li=element('li');
   li.append(element('p',language==='hi'?`${user.name} · ${user.email} · ${user.role} · ${user.deleted?'हटाया गया':user.isActive?tr('Active'):tr('Inactive')}${self?' (आप)':''}`:`${user.name} · ${user.email} · ${user.role} · ${user.deleted?'Deleted':user.isActive?'Active':'Inactive'}${self?' (you)':''}`));
   const row=element('div');
   const view=element('button',userOpenId===user.id?'Hide details':'View details','secondary');view.type='button';
   view.addEventListener('click',async()=>{
    if(userOpenId===user.id){userOpenId=null;userDetail=null;renderUsers();return}
    userOpenId=user.id;userDetail=null;renderUsers();
    try{const r=await fetch(`/api/admin/users/${user.id}`,{headers:{Authorization:`Bearer ${token}`},cache:'no-store',signal});
     if(r.status===401){login('Session expired.');return}
     if(!r.ok)throw Error();
     userDetail=await r.json();renderUsers();
    }catch(e){if(e.name!=='AbortError'){msg.textContent=tr('User management is unavailable.');userOpenId=null;renderUsers()}}
   });
   row.append(view);li.append(row);
   if(userOpenId===user.id){
    const box=element('div');
    if(userDetail?.user?.id===user.id){
     const st=userDetail.stats||{};
     box.append(element('p',language==='hi'?`भविष्यवाणियाँ: ${st.predictions??'अज्ञात'} · चैट संदेश: ${st.chatMessages??'अज्ञात'} · भेजी रिपोर्ट: ${st.reportsSubmitted??'अज्ञात'} · विरुद्ध रिपोर्ट: ${st.reportsAgainst??'अज्ञात'}`:`Predictions: ${st.predictions??'Unknown'} · Chat messages: ${st.chatMessages??'Unknown'} · Reports submitted: ${st.reportsSubmitted??'Unknown'} · Reports against: ${st.reportsAgainst??'Unknown'}`,'muted'));
    }else box.append(element('p','Loading users…','muted'));
    if(!user.deleted&&!self){
     const rlabel2=element('label','Role'),rsel2=element('select');rsel2.setAttribute('aria-label',tr('Role'));
     for(const v of ['FAN','ADMIN']){const o=element('option',v);o.value=v;rsel2.append(o)}
     rsel2.value=user.role;rlabel2.append(rsel2);
     const saveRole=element('button','Save role','secondary');saveRole.type='button';
     const toggle=element('button',user.isActive?'Deactivate user':'Reactivate user','secondary');toggle.type='button';
     const act=async(body,confirmText)=>{
      const reason=askReason();if(reason==null)return;
      if(reason.length<5||reason.length>200){msg.textContent=tr('Provide a role or active change.');return}
      if(!window.confirm(confirmText))return;
      saveRole.disabled=true;toggle.disabled=true;msg.textContent=tr('Saving…');
      try{const pr=await fetch(`/api/admin/users/${user.id}`,{method:'PATCH',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({...body,reason}),cache:'no-store',signal});
       if(pr.status===401){login('Session expired.');return}
       const result=await pr.json();if(!pr.ok)throw Error(result.error?.message||'Request failed.');
       Object.assign(user,result.user);msg.textContent=tr('User updated.');renderUsers();
      }catch(e){if(e.name!=='AbortError')msg.textContent=tr(e.message||'Request failed.');saveRole.disabled=false;toggle.disabled=false}
     };
     saveRole.addEventListener('click',()=>{if(rsel2.value===user.role)return;void act({role:rsel2.value},language==='hi'?`भूमिका ${rsel2.value} में बदलें?`:`Change role to ${rsel2.value}?`)});
     toggle.addEventListener('click',()=>void act({isActive:!user.isActive},tr(user.isActive?'Deactivate user?':'Reactivate user?')));
     box.append(rlabel2,saveRole,document.createTextNode(' '),toggle);
    }
    li.append(box);
   }
   list.append(li);
  }
  userPanel.append(list);
  if(userNextCursor){
   const more=element('button','Load more users','secondary');more.type='button';
   more.addEventListener('click',()=>void loadUsers(true));
   userPanel.append(more);
  }
 }

 let opsData=null;
 const fmtBytes=n=>{if(typeof n!=='number')return '—';if(n>=1e9)return `${(n/1e9).toFixed(2)} GB`;if(n>=1e6)return `${(n/1e6).toFixed(1)} MB`;if(n>=1e3)return `${(n/1e3).toFixed(1)} KB`;return `${n} B`};
 async function loadOps(){
  opsPanel.replaceChildren(element('h2','Operations health'),element('p','Loading operations status…','muted'));
  try{
   const r=await fetch('/api/admin/ops',{headers:{Authorization:`Bearer ${token}`},cache:'no-store',signal});
   if(r.status===401){login('Session expired.');return}
   if(!r.ok)throw Error();
   opsData=await r.json();renderOps();
  }catch(e){if(e.name==='AbortError')return;opsPanel.replaceChildren(element('h2','Operations health'),element('p','Operations status is unavailable.','error'))}
 }
 function renderOps(){
  const d=opsData||{};
  opsPanel.replaceChildren(element('h2','Operations health'));
  const refresh=element('button','Refresh','secondary');refresh.type='button';
  refresh.addEventListener('click',()=>void loadOps());
  const head=element('div');head.append(element('p',language==='hi'?`स्थिति: ${d.status||'—'}`:`Status: ${d.status||'—'}`),refresh);opsPanel.append(head);
  const alerts=Array.isArray(d.alerts)?d.alerts:[];
  if(alerts.length){const ul=element('ul');for(const a of alerts)ul.append(element('li',`${String(a.severity||'').toUpperCase()}: ${a.message||a.code||''}`));opsPanel.append(ul)}
  else opsPanel.append(element('p','No active alerts.','muted'));
  const dl=element('dl');
  const row=(k,v)=>{const w=element('div');w.append(element('dt',k),element('dd',String(v??'—')));dl.append(w)};
  row(tr('Database size'),fmtBytes(d.database?.sizeBytes));
  row(tr('Redis latency ms'),d.redis?.ok?(d.redis.latencyMs??'—'):'down');
  row(tr('Outbox pending'),d.queues?.outboxPending);
  row(tr('Commentary pending'),d.queues?.commentaryPending);
  row(tr('Commentary failed'),d.queues?.commentaryFailed);
  row(tr('Push pending'),d.queues?.pushPending);
  const svc=d.services||{};row(tr('Worker heartbeats'),['simulator','outbox','ai-worker','push'].map(name=>`${name}: ${svc[name]?.state||'no heartbeat'}`).join(' · '));
  row(tr('AI provider'),d.ai?`${d.ai.provider} · ${d.ai.model||'—'}${d.ai.budget?` · ${d.ai.budget.rpm}/min, ${d.ai.budget.rpd}/day`:''}`:'—');
  row(tr('Calibration'),d.calibration?`${tr('Fitted at')} ${new Date(d.calibration.fittedAt).toLocaleString(language==='hi'?'hi-IN':undefined)} · ${d.calibration.sampleSize}`:tr('Not fitted'));
  opsPanel.append(dl);
 }
 async function load(){
  cards.setAttribute('aria-busy','true');refresh.disabled=true;status.textContent=tr('Loading services…');
  try{
   const r=await fetch('/api/admin/services',{headers:{Authorization:`Bearer ${token}`},cache:'no-store',signal});if(r.status===401||r.status===403){login('Session expired or administrator access was revoked.');return}if(!r.ok)throw Error('Service status is temporarily unavailable.');const data=await r.json();cards.replaceChildren();
   for(const service of data.services){const card=element('article',null,'card'),heading=element('h2',service.name),state=element('p',service.state.toUpperCase(),`state ${['healthy','observed','unknown','unavailable','stale','degraded'].includes(service.state)?service.state:'unknown'}`),detail=element('p',service.detail,'muted');card.append(heading,state,detail);
    if(service.lastHeartbeat)card.append(element('p',language==='hi'?`पिछली वर्कर सूचना: ${service.lastHeartbeat}`:`Last heartbeat: ${service.lastHeartbeat}`,'muted'));if(service.lastError)card.append(element('p',language==='hi'?`पिछली दर्ज त्रुटि: ${service.lastError.code} (${service.lastError.at})`:`Last reported error: ${service.lastError.code} (${service.lastError.at})`,'error'));if(service.queue)card.append(element('p',language==='hi'?`लंबित आउटबॉक्स नमूना: ${service.queue.atLeast?'कम से कम ':''}${service.queue.pendingSample}; सबसे पुराना: ${service.queue.oldestAt||'कोई नहीं'}; नमूने में त्रुटियाँ: ${service.queue.errorsInSample}`:`Pending outbox sample: ${service.queue.atLeast?'at least ':''}${service.queue.pendingSample}; oldest: ${service.queue.oldestAt||'none'}; errors in sample: ${service.queue.errorsInSample}`,'muted'));
    if(service.id==='simulator'&&service.control)card.append(element('p',language==='hi'?`अनुरोधित: ${tr(service.control.desired)}। वर्कर की पिछली सूचना: ${tr(service.control.observed)}।`:`Desired: ${service.control.desired}. Last worker observation: ${service.control.observed}.`, 'muted'));cards.append(card)
   }
   match.replaceChildren(element('h2','Latest recorded match'));const dl=element('dl');for(const [key,value] of [['Match number',data.match?.number],['Sequence',data.match?.lastSeq],['Last delivery',data.match?.lastDeliveryAt],['Last interval (ms)',data.match?.lastIntervalMs],['Match status',data.match?.status]])dl.append(element('dt',key),element('dd',value==null?'Unknown':String(value)));match.append(dl);status.textContent=language==='hi'?`जाँचा: ${data.checkedAt}। अज्ञात का मतलब बंद नहीं है।`:`Checked ${data.checkedAt}. Unknown does not mean stopped.`;
   policy.replaceChildren(element('h2','Desired policies'),element('p','Loading policies…','muted'));
   try{
    const pr=await fetch('/api/admin/service-policies',{headers:{Authorization:`Bearer ${token}`},cache:'no-store',signal});if(pr.status===401||pr.status===403){login('Session expired or administrator access was revoked.');return}if(!pr.ok)throw Error();const pd=await pr.json();policy.replaceChildren(element('h2','Desired policies'),element('p',language==='hi'?`संचालन मोड: ${tr(pd.mode)}। सिम्युलेटर और AI नीतियाँ केवल अपडेट की गई विकास-मोड सेवाओं पर लागू हैं। परिवर्तन वर्कर या प्रदाता की सेहत की पुष्टि नहीं करते।`:`Operating mode: ${pd.mode}. Simulator and AI policies are enforced only by updated development-mode services. Changes do not confirm worker or provider health.`, 'muted'));const list=element('dl');for(const p of pd.policies)list.append(element('dt',p.service),element('dd',p.desiredEnabled===null?'Not set':p.desiredEnabled?'Desired enabled':'Desired disabled'));policy.append(list);
    if(pd.mode==='development'){
     const available=pd.policies.filter(p=>['commentary','ask','moderation','summary'].includes(p.service)&&Number.isSafeInteger(p.version));
     if(available.length){const section=element('section'),form=element('form'),heading=element('h2','AI feature policy'),hint=element('p','Changes are audited. Disabling moderation rejects new chat; summaries still require the existing model and quota configuration.','muted'),label=element('label','AI feature'),select=element('select');for(const p of available){const o=element('option',p.service);o.value=p.service;select.append(o)}label.append(select);const actionLabel=element('label','Requested state'),action=element('select');for(const [v,t] of [['false','Disable'],['true','Enable']]){const o=element('option',t);o.value=v;action.append(o)}actionLabel.append(action);const reasonLabel=element('label','AI policy reason (5–200 characters)'),reason=element('input');reason.required=true;reason.minLength=5;reason.maxLength=200;reasonLabel.append(reason);const submit=element('button','Update AI policy'),message=element('p','','muted');message.setAttribute('role','status');form.append(label,actionLabel,reasonLabel,submit,message);section.append(heading,hint,form);policy.append(section);
      form.addEventListener('submit',async event=>{event.preventDefault();const item=available.find(x=>x.service===select.value);if(!item||!window.confirm(language==='hi'?`विकास मोड में ${tr(item.service)} को ${action.value==='true'?'चालू':'बंद'} करने का अनुरोध भेजें?`:`Request ${action.value==='true'?'enable':'disable'} for ${item.service} in development mode?`))return;submit.disabled=true;try{const r=await fetch(`/api/admin/service-policies/${item.service}`,{method:'PUT',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({enabled:action.value==='true',expectedVersion:item.version,reason:reason.value}),cache:'no-store',signal});if(r.status===401){login('Session expired.');return}const result=await r.json();if(!r.ok)throw Error(result.error?.message||'Request failed.');await load();status.textContent=tr('AI policy request recorded. In-flight work may finish; worker and provider health are not confirmed.');status.focus()}catch(e){if(e.name!=='AbortError')message.textContent=tr(e.message||'Request failed.')}finally{submit.disabled=false}})
     }
    }
    const simulator=pd.policies.find(p=>p.service==='simulator');
    if(pd.mode==='development'&&simulator&&Number.isSafeInteger(simulator.version)){
     const section=element('section'),heading=element('h2','Simulator pause and resume'),description=element('p','Changes are requests until a matching fresh worker heartbeat is observed. Resume does not start a stopped worker.','muted'),form=element('form'),label=element('label','Reason (5–200 characters)'),reason=element('input');reason.required=true;reason.minLength=5;reason.maxLength=200;label.append(reason);const pause=element('button','Request pause'),resume=element('button','Request resume','secondary'),message=element('p','','muted');message.setAttribute('role','status');pause.type='submit';pause.value='pause';resume.type='submit';resume.value='resume';form.append(label,pause,document.createTextNode(' '),resume,message);section.append(heading,description,form);policy.append(section);
     form.addEventListener('submit',async event=>{event.preventDefault();const action=event.submitter?.value;if(!['pause','resume'].includes(action)||!window.confirm(language==='hi'?`विकास मोड में सिम्युलेटर ${action==='pause'?'रोकने':'फिर चलाने'} का अनुरोध भेजें?`:`Request simulator ${action} in development mode?`))return;pause.disabled=true;resume.disabled=true;message.textContent=tr('Submitting request…');try{const response=await fetch(`/api/admin/simulator/${action}`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({expectedVersion:simulator.version,reason:reason.value}),cache:'no-store',signal});if(response.status===401){login('Session expired.');return}const result=await response.json();if(!response.ok)throw Error(result.error?.message||'Request failed.');await load();status.textContent=language==='hi'?`${action==='pause'?'रोकने':'फिर चलाने'} का अनुरोध दर्ज हुआ। वर्कर की नवीनतम सूचना जाँचें; इस जवाब से उसकी गारंटी नहीं है।`:`${action==='pause'?'Pause':'Resume'} request recorded. Check the latest worker observation; it is not guaranteed by this response.`;status.focus()}catch(e){if(e.name!=='AbortError')message.textContent=tr(e.message||'Request failed.')}finally{pause.disabled=false;resume.disabled=false}})
    }else policy.append(element('p','Simulator controls are blocked in competition mode or policy data is unavailable.','muted'));
   }catch(e){if(e.name==='AbortError')return;policy.replaceChildren(element('h2','Desired policies'),element('p','Policy status is unavailable.','error'))}
   audit.replaceChildren(element('h2','Recent policy audit'),element('p','Loading audit…','muted'));
   try{const ar=await fetch('/api/admin/service-policy-audit',{headers:{Authorization:`Bearer ${token}`},cache:'no-store',signal});if(ar.status===401||ar.status===403){login('Session expired or administrator access was revoked.');return}if(!ar.ok)throw Error();const data=await ar.json();if(!Array.isArray(data.events))throw Error();audit.replaceChildren(element('h2','Recent policy audit'),element('p','Last 50 recorded policy events. Failed authentication and infrastructure failures may not be recorded.','muted'));if(!data.events.length)audit.append(element('p','No recorded policy events.','muted'));else{const list=element('ol');for(const e of data.events.slice(0,50)){const item=element('li'),summary=element('p',language==='hi'?`${e.createdAt||'अज्ञात समय'} · ${tr(e.service||'unknown')} · ${tr(e.outcome||'unknown')}`:`${e.createdAt||'Unknown time'} · ${e.service||'unknown'} · ${e.outcome||'unknown'}`),details=element('p',language==='hi'?`कार्रवाई: ${tr(e.action||'unknown')}; कर्ता: ${e.actorId||'अज्ञात'}; कारण: ${e.reason||'दर्ज नहीं'}`:`Action: ${e.action||'unknown'}; actor: ${e.actorId||'unknown'}; reason: ${e.reason||'not recorded'}`,'muted');item.append(summary,details);list.append(item)}audit.append(list)}}catch(e){if(e.name==='AbortError')return;audit.replaceChildren(element('h2','Recent policy audit'),element('p','Audit records are unavailable.','error'))}
   workers.replaceChildren(element('h2','Worker requests'),element('p','Loading worker requests…','muted'));
   try{
    const wr=await fetch('/api/admin/worker-requests',{headers:{Authorization:`Bearer ${token}`},cache:'no-store',signal});if(wr.status===401||wr.status===403){login('Session expired or administrator access was revoked.');return}if(!wr.ok)throw Error();const wd=await wr.json();if(!Array.isArray(wd.requests)||!Array.isArray(wd.recoveries)||!Array.isArray(wd.events))throw Error();
    workers.replaceChildren(element('h2','Worker requests'),element('p','Request status is not worker health. Stopping outbox or push can delay delivery; in-flight actions and queued events may continue. Do not replay an uncertain request.','muted'));
    if(wd.mode==='development'&&wd.configured===true&&typeof globalThis.crypto?.randomUUID==='function'){
     const form=element('form'),wlabel=element('label','Worker'),worker=element('select');worker.setAttribute('aria-label',tr('Worker'));for(const name of ['simulator','outbox','ai','push']){const option=element('option',name);option.value=name;worker.append(option)}wlabel.append(worker);const alabel=element('label','Worker action'),action=element('select');action.setAttribute('aria-label',tr('Worker action'));for(const name of ['start','stop','restart']){const option=element('option',name);option.value=name;action.append(option)}alabel.append(action);const rlabel=element('label','Worker request reason (5–200 characters)'),reason=element('input');reason.required=true;reason.minLength=5;reason.maxLength=200;rlabel.append(reason);const submit=element('button','Request worker action'),message=element('p','','muted');message.setAttribute('role','status');form.append(wlabel,alabel,rlabel,submit,message);workers.append(form);
     form.addEventListener('submit',async event=>{event.preventDefault();if(!window.confirm(language==='hi'?`विकास मोड में ${tr(worker.value)} को ${tr(action.value)} का अनुरोध भेजें? इससे सेवा बाधित हो सकती है।`:`Request ${action.value} for ${worker.value} in development mode? This may interrupt service.`))return;const id=crypto.randomUUID();submit.disabled=true;message.textContent=language==='hi'?`अनुरोध ${id} भेजा जा रहा है। जवाब न मिले तो दूसरी कार्रवाई से पहले उसकी स्थिति जाँचें।`:`Submitting request ${id}. If the response is lost, check its status before taking another action.`;try{const response=await fetch('/api/admin/worker-requests',{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({id,worker:worker.value,action:action.value,reason:reason.value}),cache:'no-store',signal});if(response.status===401){login('Session expired.');return}const result=await response.json();if(!response.ok)throw Error(result.error?.message||'Request failed.');await load();status.textContent=language==='hi'?`अनुरोध ${id} दर्ज हुआ। वर्कर अनुरोध की स्थिति जाँचें; वर्कर की सेहत अज्ञात है।`:`Request ${id} recorded. Check worker request status; health is unknown.`;status.focus()}catch(e){if(e.name!=='AbortError')message.textContent=language==='hi'?`अनुरोध ${id}: ${tr(e.message||'जवाब उपलब्ध नहीं')}। फिर प्रयास करने से पहले स्थिति जाँचें।`:`Request ${id}: ${e.message||'response unavailable'}. Check status before retrying.`}finally{submit.disabled=false}})
    }else workers.append(element('p','Worker controls are unavailable in competition mode, without configured local supervisor access, or without secure request IDs.','muted'));
    workers.append(element('h3','Recent worker request history'));if(!wd.requests.length)workers.append(element('p','No worker requests recorded.','muted'));else{const list=element('ol');for(const entry of wd.requests.slice(0,50)){const li=element('li');li.append(element('p',language==='hi'?`${entry.created_at||'अज्ञात समय'} · ${tr(entry.worker)} · ${tr(entry.action)} · ${tr(entry.status)}`:`${entry.created_at||'Unknown time'} · ${entry.worker} · ${entry.action} · ${entry.status}`),element('p',language==='hi'?`अनुरोध: ${entry.id}; कर्ता: ${entry.actor_id}; कारण: ${entry.reason}`:`Request: ${entry.id}; actor: ${entry.actor_id}; reason: ${entry.reason}`,'muted'));list.append(li)}workers.append(list)}
    workers.append(element('h3','Recent worker audit events'));if(!wd.events.length)workers.append(element('p','No worker audit events recorded.','muted'));else{const list=element('ol');for(const event of wd.events.slice(0,100))list.append(element('li',language==='hi'?`${event.created_at||'अज्ञात समय'} · ${tr(event.event)} · अनुरोध ${event.request_id}`:`${event.created_at||'Unknown time'} · ${event.event} · request ${event.request_id}`));workers.append(list)}
    workers.append(element('h3','Recent recovery audit'));if(!wd.recoveries.length)workers.append(element('p','No recoveries recorded.','muted'));else{const list=element('ol');for(const entry of wd.recoveries.slice(0,50)){const li=element('li');li.append(element('p',language==='hi'?`${entry.created_at||'अज्ञात समय'} · ${entry.unresolved_count} अनिश्चित अनुरोध`:`${entry.created_at||'Unknown time'} · ${entry.unresolved_count} uncertain requests`),element('p',language==='hi'?`कर्ता: ${entry.actor_id}; कारण: ${entry.reason}`:`Actor: ${entry.actor_id}; reason: ${entry.reason}`,'muted'));list.append(li)}workers.append(list)}
   }catch(e){if(e.name==='AbortError')return;workers.replaceChildren(element('h2','Worker requests'),element('p','Worker request history is unavailable; controls are disabled.','error'))}
   await loadReports();await loadFixtureMode();await loadCalibration();await loadAiHealth(false);await loadUsers();await loadOps();
  }catch(e){if(e.name==='AbortError')return;cards.replaceChildren();match.replaceChildren();policy.replaceChildren();audit.replaceChildren();workers.replaceChildren();reports.replaceChildren();fixtureModePanel.replaceChildren();calibrationPanel.replaceChildren();aiHealthPanel.replaceChildren();userPanel.replaceChildren();opsPanel.replaceChildren();status.textContent=tr(e.message||'Service status unavailable.')}finally{cards.removeAttribute('aria-busy');refresh.disabled=false}
 }
 await load()
}
login();
