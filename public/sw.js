const CACHE='chaengyeojwo-v5-guest-itinerary';
const ASSETS=['./','./chaengyeojwo.html','./calendar.html','./connect.html','./bluecloud.html','./manifest.webmanifest','./icon.svg','./icon-192.png','./icon-512.png','./guest.js','./itinerary.js'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)));self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('chaengyeojwo-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==self.location.origin||u.pathname.startsWith('/api/')||u.pathname.startsWith('/auth/')||u.pathname.endsWith('/mcp'))return;
e.respondWith(fetch(e.request).then(r=>{if(r.ok){const copy=r.clone();caches.open(CACHE).then(c=>c.put(e.request,copy));}return r}).catch(()=>caches.match(e.request).then(r=>r||Response.error())))});

self.addEventListener('push',e=>{let p={};try{p=e.data?.json()||{}}catch{};e.waitUntil(self.registration.showNotification(p.title||'블루클라우드', {body:p.body||'리마인더를 확인하세요.',icon:'./icon-192.png',data:{url:'/bluecloud.html'}}))});
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(clients.openWindow('/bluecloud.html'))});
