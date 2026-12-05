const CACHE = "back-row-76e5bd988d40";
const FILES = ["./","assets/deck-Dc1EgJ6z.js","assets/main-Dsy7vJiK.js","assets/drag-measure-D2HzOURy.js","assets/format-CxzhixIR.js","assets/layout-fetched-DwjkAhXx.js","assets/measure-CeNrcmhI.js","assets/atkinson-hyperlegible-next-latin-ext-wght-normal-C6vrW8VD.woff2","assets/atkinson-hyperlegible-next-latin-wght-normal-BcXVPD7q.woff2","assets/big-shoulders-display-latin-ext-wght-normal-EP2r9iG4.woff2","assets/big-shoulders-display-latin-wght-normal-Bn_gnr7w.woff2","assets/big-shoulders-display-vietnamese-wght-normal-B-JM5mJH.woff2","assets/deck-CDJj-BG8.css","assets/format-COy5Nj2S.css","assets/lexend-latin-wght-normal-ci0D1wrL.woff2","assets/pdf.worker.min-CIqJB0yW.mjs","icon-192.png","icon-512.png","icon.svg","manifest.webmanifest","peeps.png","samples/lecture-fixed.pdf","samples/lecture.pdf"];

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
