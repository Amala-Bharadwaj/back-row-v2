import { defineConfig } from "vitest/config";

export default defineConfig({
  base: process.env.BASE_PATH ?? "/back-row/",
  test: {
    testTimeout: 60000,
  },
});
