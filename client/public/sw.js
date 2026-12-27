importScripts('/notification-i18n.js');
/* Public app shell and public demo scorecard only. Never cache authenticated responses. */
const VERSION='__BUILD_VERSION__';
const SHELL='krikbuzz-shell-'+VERSION,DATA='krikbuzz-public-scorecard-v1';
const shellUrls=['/','/offline.html','/notification-i18n.js','/manifest.webmanifest','/logo.png','/launch.mp4','/icon-192.png','/icon-512.png','/stadium-night.jpg','/match-stadium.jpg','/prediction-trophy.jpg','/fonts/manrope-variable.ttf','/fonts/manrope-700.ttf','/fonts/barlow-condensed-800.ttf'];
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(SHELL);const html=await fetch('/',{cache:'no-store'});if(!html.ok)throw Error('App shell unavailable');
 const text=await html.clone().text();const assets=[...text.matchAll(/(?:src|href)="(\/assets\/[^"?]+)"/g)].map(x=>x[1]);
 await cache.addAll([...new Set([...shellUrls,...assets])]);await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith('krikbuzz-shell-')&&k!==SHELL)await caches.delete(k);await self.clients.claim()})()));
const publicPaths=new Set(['/api/matches','/api/matches/demo','/api/matches/demo/scorecard']);
async function publicData(request){const cache=await caches.open(DATA);try{const response=await fetch(request);if(response.ok&&response.headers.get('content-type')?.includes('application/json')){const h=new Headers(response.headers);h.set('X-Krikbuzz-Cached-At',new Date().toISOString());const body=await response.clone().blob();await cache.put(request,new Response(body,{status:response.status,statusText:response.statusText,headers:h}))}return response}catch{const cached=await cache.match(request);if(!cached)return new Response(JSON.stringify({error:{message:'No saved scorecard is available offline.'}}),{status:503,headers:{'Content-Type':'application/json'}});const headers=new Headers(cached.headers);headers.set('X-Krikbuzz-Offline','1');return new Response(await cached.blob(),{status:cached.status,statusText:cached.statusText,headers})}}
self.addEventListener('fetch',event=>{const r=event.request,u=new URL(r.url);if(r.method!=='GET'||u.origin!==self.location.origin)return;
 if(publicPaths.has(u.pathname)&&!u.search&&!r.headers.has('authorization')){event.respondWith(publicData(r));return}
 if(u.pathname.startsWith('/api/')||u.pathname==='/ws')return;
 if(r.mode==='navigate'){event.respondWith(fetch(r).catch(async()=>await caches.match('/')||await caches.match('/offline.html')));return}
 event.respondWith(caches.match(r).then(cached=>cached||fetch(r)));
});
self.addEventListener('push',event=>{let data={};try{data=event.data?.json()||{}}catch{}event.waitUntil((async()=>{let language='en';try{const cache=await caches.open('krikbuzz-language-v1');const saved=await cache.match('/__krikbuzz-language');if(saved&&await saved.text()==='hi')language='hi'}catch{}const text=self.krikbuzzNotificationText(data,language);await self.registration.showNotification(text.title,{body:text.body,lang:text.lang,icon:'/icon-192.png',badge:'/icon-192.png',data:{url:'/'}})})())});
self.addEventListener('notificationclick',event=>{event.notification.close();event.waitUntil((async()=>{for(const c of await self.clients.matchAll({type:'window',includeUncontrolled:true}))if(new URL(c.url).origin===self.location.origin){await c.focus();return}await self.clients.openWindow('/')})())});
