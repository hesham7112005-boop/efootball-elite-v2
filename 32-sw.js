var C="ee-img-v160",P="ee-page-v160",SHELL="/__shell";
self.addEventListener("install",function(){self.skipWaiting()});
self.addEventListener("activate",function(e){e.waitUntil(caches.keys().then(function(k){return Promise.all(k.filter(function(n){return (n.indexOf("ee-page-")===0||n.indexOf("ee-img-")===0)&&n!==P&&n!==C}).map(function(n){return caches.delete(n)}))}).then(function(){return self.clients.claim()}))});
function refresh(req){return fetch(req.url,{cache:"no-cache",credentials:"same-origin"}).then(function(r){if(!r||!r.ok||r.type==="opaqueredirect")return r;var c=r.clone();return caches.open(P).then(function(cache){return cache.match(SHELL).then(function(old){var oldT=old?old.text():Promise.resolve(null);return Promise.all([oldT,c.text()]).then(function(v){var changed=v[0]!==null&&v[0]!==v[1];return cache.put(SHELL,new Response(v[1],{headers:{"content-type":"text/html; charset=utf-8"}})).then(function(){if(changed)return self.clients.matchAll({type:"window"}).then(function(cl){cl.forEach(function(x){x.postMessage({type:"ee-update"})})})})})})}).then(function(){return r})}).catch(function(){return null})}
self.addEventListener("fetch",function(e){var r=e.request,u=new URL(r.url);
var B=(self.registration&&self.registration.scope)?new URL(self.registration.scope).pathname:"/";if(r.method==="GET"&&r.mode==="navigate"&&u.origin===self.location.origin&&(u.pathname===B||u.pathname===B+"index.html")){
e.respondWith(fetch(r,{cache:"no-store"}).then(function(n){if(n&&n.ok){var cl=n.clone();caches.open(P).then(function(c){c.put(SHELL,cl).catch(function(){})}).catch(function(){})}return n}).catch(function(){return caches.open(P).then(function(c){return c.match(SHELL)}).then(function(h){return h||fetch(r)})}));return}
if(r.method!=="GET"||r.destination!=="image"||/\/sign\/|token=/.test(r.url))return;
var imm=/\/storage\/v1\/object\/public\/(photos|lg)\//.test(r.url);
e.respondWith(caches.open(C).then(function(c){return c.match(r).then(function(hit){
if(hit&&imm)return hit;
var net=fetch(r).then(function(x){if(x&&(x.ok||x.type==="opaque"))c.put(r,x.clone()).catch(function(){});return x}).catch(function(){return hit});return hit||net})}).catch(function(){return fetch(r)}))});
