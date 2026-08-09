import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const tauriDevHostKey = "TAURI_DEV_HOST";
const viteHostKey = "VITE_HOST";
const vitePortKey = "VITE_PORT";
const viteHmrPortKey = "VITE_HMR_PORT";
const host = process.env[tauriDevHostKey];
const desktopHost = process.env[viteHostKey];
const vitePort = Number(process.env[vitePortKey] ?? "1420");
const viteHmrPort = Number(process.env[viteHmrPortKey] ?? "1422");

const viteConfig = defineConfig({
  // GitHub Pages の /murideshou/ と、固定版 /versions/<id>/ の双方で同じ成果物を開ける。
  base: "./",
  plugins: [react()],
  clearScreen: false,
  server: {
    host: host || desktopHost || false,
    port: vitePort,
    strictPort: true,
    ...(host
      ? {
          hmr: {
            protocol: "ws" as const,
            host,
            port: viteHmrPort,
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
