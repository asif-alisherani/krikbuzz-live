import React,{useEffect,useRef,useState} from 'react';

const key='krikbuzz:fan-tab:v1';
function savedToken(){try{return sessionStorage.getItem(key)||''}catch{return ''}}
function forget(){try{sessionStorage.removeItem(key)}catch{}}
function expires(token){
 try{
  const {exp}=JSON.parse(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));
  return Number.isSafeInteger(exp)?exp*1000:0;
 }catch{return 0}
}
// JWT claims are only a local expiry hint. The server authorizes every restored session.
export function useFanSession(language){
 const [session,change]=useState(null),[message,setMessage]=useState(''),[restoring,setRestoring]=useState(()=>!!savedToken());
 const generation=useRef(0),hi=language==='hi';
 useEffect(()=>{
  const token=savedToken(),controller=new AbortController(),id=++generation.current;
  if(!token){setRestoring(false);return}
  if(expires(token)<=Date.now()){forget();setRestoring(false);setMessage('expired');return}
  const timer=setTimeout(()=>controller.abort(),7000);
  (async()=>{
   try{
    const res=await fetch('/api/auth/session',{cache:'no-store',headers:{Authorization:'Bearer '+token},signal:controller.signal});
    if(generation.current!==id)return;
    if([401,403].includes(res.status)){forget();setMessage('expired');return}
    if(!res.ok)throw Error();
    const data=await res.json();
    if(data?.user?.role!=='FAN')throw Error();
    if(generation.current===id)change({token,user:data.user});
   }catch{if(generation.current===id)setMessage('unavailable')}
   finally{clearTimeout(timer);if(generation.current===id)setRestoring(false)}
  })();
  return ()=>{generation.current++;controller.abort();clearTimeout(timer)};
 },[]);
 useEffect(()=>{
  if(!session)return;
  const end=expires(session.token);
  if(!end)return;
  function check(){if(Date.now()>=end){forget();change(null);setMessage('expired')}}
  const timer=setTimeout(check,Math.max(0,end-Date.now()));
  document.addEventListener('visibilitychange',check);
  return ()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',check)};
 },[session?.token]);
 function setSession(value,remember=false){
  if(typeof value==='function'){change(value);return}
  generation.current++;setRestoring(false);forget();setMessage('');
  if(remember&&value?.user?.role==='FAN'&&expires(value.token)>Date.now()){
   try{sessionStorage.setItem(key,value.token)}catch{setMessage('storage')}
  }
  change(value);
 }
 const copy={
  expired:hi?'सत्र समाप्त हो गया है। फिर से साइन इन करें।':'Your session expired. Sign in again to continue.',
  unavailable:hi?'सत्र की पुष्टि नहीं हो सकी। कनेक्शन मिलने पर पेज फिर खोलें।':'Couldn’t verify your session. Reload when connected or sign in again.',
  storage:hi?'ब्राउज़र में सत्र सहेजा नहीं जा सका।':'Your browser could not save this session for refresh.'
 };
 return [session,setSession,copy[message],restoring];
}
export function MatchCountdown({match,previous,live,language}){
 const hi=language==='hi',due=match?.firstBallDue;
 const [now,tick]=useState(Date.now);
 useEffect(()=>{
  if(!due||!live)return;
  tick(Date.now());const timer=setInterval(()=>{tick(Date.now());if(Date.now()>=due)clearInterval(timer)},150);
  return ()=>clearInterval(timer);
 },[due,live]);
 const number=match?.cycle?.number;
 if(!live||!number||number<=previous||match?.transitioning)return <p className="muted">{hi?'अगले मैच की जानकारी आ रही है…':'Waiting for the next match update…'}</p>;
 const left=Math.max(0,Math.ceil((due-now)/1000));
 return <p className="next-match">{hi?'मैच':'Match'} #{number} · {left>0?(hi?'पहली गेंद लगभग '+left+' सेकंड में':'First ball in about '+left+'s'):(hi?'लाइव':'Live')}</p>;
}
export function LoadingMatch({label}){
 return <div className="card kb-skeleton" role="status"><span>{label}</span><i/><i/><i/></div>;
}
export function QuickLinks({navigate,language}){
 const links=[['Rankings','Standings','अंक तालिका'],['History','Past matches','पिछले मैच'],['Commentary','Ball by ball','हर गेंद']];
 return <div className="quick-links">{links.map(([page,en,hi])=><button type="button" key={page} onClick={()=>navigate(page)}>{language==='hi'?hi:en}<span aria-hidden="true">→</span></button>)}</div>
}
