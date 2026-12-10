const cacheName='kanji-relay-35';
const files=['./','style.css?v=33','klee.ttf','wave.webp','chapters.json?v=35','peer.js','qr.js','wanakana.min.js','fsrs.js','account.js?v=7','players.js?v=7','shell.js?v=14','learn.js?v=35','trace.js?v=35','trace-strokes.json?v=35','card-readings.js?v=35','study-feed.js?v=34','baba.js?v=30','game.js?v=35'];
const urls=new Set(files.map(f=>new URL(f,self.registration.scope).href));
self.addEventListener('install',e=>e.waitUntil(caches.open(cacheName).then(c=>c.addAll(files.map(f=>new Request(new URL(f,self.registration.scope),{cache:'reload'}))))));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{
  const r=e.request;
  if(r.method!=='GET'||!urls.has(r.url))return;
  e.respondWith((async()=>{
    const c=await caches.open(cacheName);
    try{
      const response=await fetch(r,{cache:'no-cache'});
      if(response.ok)await c.put(r,response.clone());
      return response;
    }catch{return await c.match(r)||Response.error()}
  })());
});
