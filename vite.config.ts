import { defineConfig } from "vite";

const tauriDevHostKey = "TAURI_DEV_HOST";
const host = process.env[tauriDevHostKey];

const viteConfig = defineConfig({
  clearScreen: false,
  server: {
    host: host || false,
    port: 1420,
    strictPort: true,
    ...(host
      ? {
          hmr: {
            protocol: "ws" as const,
            host,
            port: 1421,
          },
        }
      : {}),
    watch: {
      ignored: ["**/src-tauri/**"],
    },
  },
  preview: {
    host: "127.0.0.1",
    port: 1420,
    strictPort: true,
  },
});

export default viteConfig;
