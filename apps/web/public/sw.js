// Cache only public same-origin app shell assets, scoped to this installation.
// Other GitHub Pages projects and private/authenticated API responses are not cached.
const BASE=new URL(self.registration.scope);
const PREFIX='chronoplan-static:'+BASE.pathname+':';
const CACHE=PREFIX+'v5-3';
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
