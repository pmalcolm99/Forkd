import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    // Router tests load the whole appRouter (every router plus the Anthropic
    // SDK, sharp, etc.) on first use, inside the first test of each file. That
    // takes ~1.5s locally but can pass 5s on a shared CI runner while all
    // workspaces test in parallel. The tests themselves are fast; this only
    // gives the one-time module load room.
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
