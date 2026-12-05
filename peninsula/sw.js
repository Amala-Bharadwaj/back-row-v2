const CACHE = "back-row-1c59077da9d1";
const FILES = ["./","assets/index-B_y-9zz_.js","assets/drag-measure-BpRw35HK.js","assets/layout-fetched-D25JWC0y.js","assets/measure-BkopkuN7.js","assets/atkinson-hyperlegible-next-latin-ext-wght-normal-C6vrW8VD.woff2","assets/atkinson-hyperlegible-next-latin-wght-normal-BcXVPD7q.woff2","assets/big-shoulders-display-latin-ext-wght-normal-EP2r9iG4.woff2","assets/big-shoulders-display-latin-wght-normal-Bn_gnr7w.woff2","assets/big-shoulders-display-vietnamese-wght-normal-B-JM5mJH.woff2","assets/index-BiP-MN6H.css","assets/lexend-latin-wght-normal-ci0D1wrL.woff2","assets/pdf.worker.min-CIqJB0yW.mjs","icon-192.png","icon-512.png","icon.svg","manifest.webmanifest","peeps.png","samples/lecture-fixed.pdf","samples/lecture.pdf"];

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
  const request = event.request.mode === "navigate" ? new URL("./", self.location).href : event.request;
  event.respondWith(caches.match(request, { ignoreSearch: true }).then((hit) => hit || fetch(event.request)));
});
