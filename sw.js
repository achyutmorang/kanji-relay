const cacheName='kanji-relay-42';
const files=['./','style.css?v=34','klee.ttf','wave.webp','chapters.json?v=40','peer.js','qr.js','wanakana.min.js','fsrs.js','account.js?v=7','players.js?v=7','shell.js?v=14','learn.js?v=36','anki-learn.js?v=1','trace.js?v=40','trace-strokes.json?v=40','card-readings.js?v=37','study-feed.js?v=35','baba.js?v=37','game.js?v=42'];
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
