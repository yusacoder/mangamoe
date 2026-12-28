self.addEventListener('install',e=>e.waitUntil(caches.open('moe-violet-1').then(c=>c.addAll(['/moe-logo.svg','/icon-192.png']))))
self.addEventListener('fetch',e=>{
const url=new URL(e.request.url)
if(url.origin===self.location.origin&&/^\/(moe-logo\.svg|icon-192\.png)$/.test(url.pathname))e.respondWith(caches.open('moe-violet-1').then(c=>c.match(e.request)).then(x=>x||fetch(e.request)))
})
self.addEventListener("activate",e=>e.waitUntil(caches.delete("moe-1")))
