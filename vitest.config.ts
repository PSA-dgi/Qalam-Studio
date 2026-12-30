import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/unit/**/*.test.ts", "tests/shaping/**/*.test.ts"],
    environment: "node",
    reporters: "default",
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
