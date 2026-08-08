import { defineConfig } from "vitest/config";

const vitestConfig = defineConfig({
  test: {
    include: ["src/**/*.test.{ts,tsx}", "scripts/**/*.test.ts"],
    exclude: [".direnv/**", "dist/**", "node_modules/**"],
  },
});

export default vitestConfig;
