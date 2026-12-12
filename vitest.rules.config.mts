import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// Runs against the Firestore and Storage emulators: `npm run test:rules`.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    environment: "node",
    include: ["tests/rules/**/*.test.ts"],
    fileParallelism: false,
    testTimeout: 20_000,
  },
});
