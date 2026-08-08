import { defineConfig } from "vitest/config";

const vitestConfig = defineConfig({
  test: {
    include: ["src/app.test.ts"],
    exclude: [".direnv/**", "dist/**", "node_modules/**"],
  },
});

export default vitestConfig;
