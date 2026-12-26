// Cache only public same-origin app shell assets, scoped to this installation.
// Other GitHub Pages projects and private/authenticated API responses are not cached.
const BASE=new URL(self.registration.scope);
const PREFIX='chronoplan-static:'+BASE.pathname+':';
const CACHE=PREFIX+'v7-main';
const scoped=path=>new URL(path,BASE).href;
const ROOT=BASE.href;
const SHELL=[ROOT,scoped('manifest.webmanifest'),scoped('icon-192.png'),scoped('icon-512.png')];
const inScope=url=>url.origin===BASE.origin&&url.pathname.startsWith(BASE.pathname);
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const c=await caches.open(CACHE);await c.addAll(SHELL);
 const response=await c.match(ROOT);if(!response)throw Error('App shell unavailable');
 const html=await response.text();
 const assets=[...html.matchAll(/(?:src|href)=["']([^"']+)["']/g)].map(m=>new URL(m[1],BASE)).filter(url=>inScope(url)&&url.pathname.startsWith(BASE.pathname+'assets/')).map(url=>url.href);
 if(assets.length)await c.addAll([...new Set(assets)]);
})()));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE&&(k.startsWith(PREFIX)||(BASE.pathname==='/'&&k==='chronoplan-static-v5-2'))).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 const url=new URL(e.request.url);
 if(e.request.method!=='GET'||!inScope(url))return;
 if(e.request.mode==='navigate'){
   e.respondWith(fetch(e.request).then(response=>{if(response.ok&&url.pathname===BASE.pathname&&!url.search){const copy=response.clone();caches.open(CACHE).then(c=>c.put(ROOT,copy))}return response}).catch(()=>caches.match(ROOT).then(r=>r||Response.error())));return;
 }
 if(url.pathname.startsWith(BASE.pathname+'assets/')||SHELL.includes(url.href)){
   e.respondWith(caches.match(e.request).then(cached=>cached||fetch(e.request).then(response=>{if(response.ok){const copy=response.clone();caches.open(CACHE).then(c=>c.put(e.request,copy))}return response})));return;
 }
});

// Push setup can detect an old worker without requesting permission or
// silently replacing an active editor's application version.
self.addEventListener('message',e=>{
 if(e.data?.type==='CP_PUSH_CAPABILITIES'&&e.ports?.[0])e.ports[0].postMessage({webPush:true});
});
const safeTarget=value=>value==='teacher'?'teacher':'notifications';
const notificationURL=target=>{
 const url=new URL(ROOT);
 url.hash=safeTarget(target);
 return url.href;
};
self.addEventListener('push',e=>{
 e.waitUntil((async()=>{
  let payload={};
  try{payload=e.data?.json()||{}}catch{/* Invalid payloads stay generic. */}
  const target=safeTarget(payload.target);
  // A reminder may disclose its start time, never names, contacts, or
  // arbitrary untrusted message bodies on a device lock screen.
  const goodTitle=payload.title==='Upcoming class';
  const body=goodTitle&&target==='teacher'&&typeof payload.body==='string'&&payload.body.length<=110&&/^Your published class starts at (?:0?[1-9]|1[0-2]):[0-5][0-9] (?:AM|PM) \((?:IST|UTC|GMT|[A-Za-z_]+(?:\/[A-Za-z0-9_+\-]+){1,2})\)\.$/.test(payload.body)?payload.body:'Open ChronoPlan to review your latest update.';
  const tag=typeof payload.tag==='string'&&/^chronoplan-reminder-[a-zA-Z0-9-]{1,55}$/.test(payload.tag)?payload.tag:'chronoplan-update';
  await self.registration.showNotification(goodTitle?'Upcoming class':'ChronoPlan update',{body,tag,icon:scoped('icon-192.png'),badge:scoped('icon-192.png'),data:{target},renotify:false});
 })());
});
self.addEventListener('notificationclick',e=>{
 e.notification.close();
 e.waitUntil((async()=>{
  const destination=notificationURL(e.notification.data?.target);
  // Only reuse a ChronoPlan workspace tab, not another project or an open
  // reception kiosk/public board. Never navigate to a URL in the payload.
  const tabs=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  for(const client of tabs){
   try{
    const url=new URL(client.url);
    if(!inScope(url)||url.pathname!==BASE.pathname)continue;
    if(url.href===destination){await client.focus();return}
    const navigated=await client.navigate(destination);
    if(navigated){await navigated.focus();return}
   }catch{/* Try an eligible tab or open this same-origin workspace. */}
  }
  await self.clients.openWindow(destination);
 })());
});
