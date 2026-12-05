import { createHash } from "node:crypto";
import { readdirSync } from "node:fs";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { type Plugin } from "vite";
import { defineConfig } from "vitest/config";

function offline(): Plugin {
  return {
    name: "back-row-offline",
    apply: "build",
    generateBundle(_, bundle) {
      const publicFiles = readdirSync("public", { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => `${entry.parentPath.slice("public".length + 1).replaceAll("\\", "/")}/${entry.name}`.replace(/^\//, ""));
      const files = ["./", ...Object.keys(bundle).filter((file) => file !== "index.html"), ...publicFiles];
      const version = createHash("sha256").update(files.join("\n")).digest("hex").slice(0, 12);
      this.emitFile({
        type: "asset",
        fileName: "sw.js",
        source: `const CACHE = "back-row-${version}";
const FILES = ${JSON.stringify(files)};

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
`,
      });
    },
  };
}

export default defineConfig({
  base: process.env.BASE_PATH ?? "/back-row/",
  plugins: [react(), tailwindcss(), offline()],
  build: {
    rolldownOptions: {
      input: { main: "index.html", deck: "deck.html" },
    },
  },
  test: {
    testTimeout: 60000,
  },
});
