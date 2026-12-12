/* Kill switch: este domínio não é mais um app instalável.
   O app oficial único vive em portugues-em-questoes-site.vercel.app.
   Este service worker se desregistra e limpa os caches antigos. */
self.addEventListener('install',function(){self.skipWaiting();});
self.addEventListener('activate',function(event){
  event.waitUntil((async function(){
    try{var keys=await caches.keys();await Promise.all(keys.map(function(k){return caches.delete(k);}));}catch(e){}
    try{await self.registration.unregister();}catch(e){}
    try{var clients=await self.clients.matchAll({type:'window'});clients.forEach(function(c){c.navigate(c.url);});}catch(e){}
  })());
});
