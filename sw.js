const CACHE = "little-ear-v11";
const OFFLINE_CACHE = "little-ear-offline";
const APP_SHELL = ["./", "./index.html", "./style.css", "./main.js", "./resources/shared/audio/words/en-au/commander-keane/recordings.js", "./manifest.webmanifest?v=4", "./resources/brand/listen-speak-read-any-192-v4.png", "./resources/brand/listen-speak-read-any-512-v4.png", "./resources/brand/listen-speak-read-maskable-192-v4.png", "./resources/brand/listen-speak-read-maskable-512-v4.png", "./resources/curricula/shenzhen-hj-2025-grade-2-semester-1/offline-assets.js"];
self.addEventListener("install", (event) => event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting())));
self.addEventListener("activate", (event) => event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE && key !== OFFLINE_CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (event.request.cache === "reload") {
    event.respondWith(fetch(event.request).then((response) => response.ok ? response : caches.match(event.request)).catch(() => caches.match(event.request).then((cached) => cached || Response.error())));
    return;
  }
  if (/\/videos\/.*\.(?:mp4|webm|m4v)$/i.test(url.pathname)) {
    event.respondWith(event.request.headers.has("range")
      ? cachedMediaRange(event.request,"video/mp4",false)
      : caches.open(OFFLINE_CACHE).then((cache)=>cache.match(event.request.url)).then((cached)=>cached||fetch(event.request)));
    return;
  }
  if (event.request.headers.has("range") && /\.m4a$/i.test(url.pathname)) {
    event.respondWith(cachedMediaRange(event.request,"audio/mp4",true));
    return;
  }
  // Always fetch app code, course data and the course's offline manifest first.
  // A changed offline-manifest version then makes the download button offer a
  // refresh; pages and audio remain cache-first until the user accepts it.
  const isFreshCode=url.pathname.endsWith("/commander-keane/recordings.js") || event.request.mode === "navigate" || /\/(?:main\.js|style\.css|index\.html|manifest\.webmanifest)$/.test(url.pathname) || /\/content\/.*\.js$/.test(url.pathname) || /\/resources\/curricula\/[^/]+\/(?:offline-assets\.js|audio\/manifest\.js|videos\/manifest\.js)$/.test(url.pathname);
  if (isFreshCode) {
    const freshRequest=/\/offline-assets\.js$/.test(url.pathname) ? new Request(event.request,{cache:"no-store"}) : event.request;
    event.respondWith(fetch(freshRequest).then((response) => {
      if (response.ok) { const copy = response.clone(); caches.open(CACHE).then((cache) => cache.put(event.request, copy)); }
      return response;
    }).catch(() => caches.match(event.request).then((cached) => cached || Response.error())));
    return;
  }
  event.respondWith(caches.open(OFFLINE_CACHE).then((cache)=>cache.match(event.request)).then((offline)=>offline||caches.match(event.request)).then((cached) => cached || fetch(event.request).then((response) => {
    if (response.ok && new URL(event.request.url).origin === self.location.origin) {
      const copy = response.clone(); caches.open(CACHE).then((cache) => cache.put(event.request, copy));
    }
    return response;
  })));
});
async function cachedMediaRange(request,contentType,allowRuntimeCache) {
  const offline=await caches.open(OFFLINE_CACHE);
  const response=await offline.match(request.url)||(allowRuntimeCache?await caches.match(request.url):null);
  if(!response||response.status!==200)return fetch(request);
  const bytes=await response.arrayBuffer(), size=bytes.byteLength;
  const range=/^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range")||"");
  if(!range||(!range[1]&&!range[2]))return new Response(null,{status:416,headers:{"Content-Range":`bytes */${size}`}});
  const start=range[1]?Number(range[1]):Math.max(0,size-Number(range[2]));
  const end=range[1]&&range[2]?Math.min(Number(range[2]),size-1):size-1;
  if(start>=size||end<start)return new Response(null,{status:416,headers:{"Content-Range":`bytes */${size}`}});
  const headers=new Headers(response.headers);
  headers.delete("Content-Encoding");
  headers.set("Content-Type",contentType); headers.set("Accept-Ranges","bytes");
  headers.set("Content-Range",`bytes ${start}-${end}/${size}`); headers.set("Content-Length",String(end-start+1));
  return new Response(bytes.slice(start,end+1),{status:206,statusText:"Partial Content",headers});
}
