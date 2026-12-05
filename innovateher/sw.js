const CACHE = "back-row-8bcbfdc43576";
const FILES = ["./","assets/deck-CABPpxpI.js","assets/main-BzbjuaZq.js","assets/drag-measure-BExbPsSP.js","assets/format-D5kIdBeo.js","assets/layout-fetched-D1_xcc6l.js","assets/measure-CmpAPd9y.js","assets/atkinson-hyperlegible-next-latin-ext-wght-normal-C6vrW8VD.woff2","assets/atkinson-hyperlegible-next-latin-wght-normal-BcXVPD7q.woff2","assets/big-shoulders-display-latin-ext-wght-normal-EP2r9iG4.woff2","assets/big-shoulders-display-latin-wght-normal-Bn_gnr7w.woff2","assets/big-shoulders-display-vietnamese-wght-normal-B-JM5mJH.woff2","assets/deck-CDJj-BG8.css","assets/format-BwXCNuh2.css","assets/lexend-latin-wght-normal-ci0D1wrL.woff2","assets/pdf.worker.min-CIqJB0yW.mjs","icon-192.png","icon-512.png","icon.svg","manifest.webmanifest","peeps.png","samples/lecture-fixed.pdf","samples/lecture.pdf"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const home = new URL("./", self.location).href;
  event.respondWith(
    caches
      .match(event.request, { ignoreSearch: true })
      .then((hit) => hit || (event.request.mode === "navigate" ? caches.match(home) : undefined))
      .then((hit) => hit || fetch(event.request)),
  );
});
