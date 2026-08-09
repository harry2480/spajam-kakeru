import { describe, expect, it, vi } from "vitest";

import {
  createTauriViteEnvironment,
  desktopViteHost,
  isAndroidTauriTarget,
  prepareTauriDevEnvironment,
  tauriFrontendPort,
  tauriHmrPort,
} from "./dev-tauri.mjs";

describe("prepareTauriDevEnvironment", () => {
  it("adds adb reverse before Vite startup when Tauri targets Android", () => {
    const writeLocalProperties = vi.fn();
    const execFileSyncImpl = vi.fn();

    const result = prepareTauriDevEnvironment({
      env: {
        PATH: "/tmp/bin",
        TAURI_DEV_HOST: "192.168.0.7",
        TAURI_ENV_PLATFORM: "android",
      },
      writeLocalProperties,
      execFileSyncImpl,
    });

    expect(writeLocalProperties).toHaveBeenCalledWith({
      env: {
        PATH: "/tmp/bin",
        TAURI_DEV_HOST: "192.168.0.7",
        TAURI_ENV_PLATFORM: "android",
      },
    });
    expect(execFileSyncImpl).toHaveBeenNthCalledWith(
      1,
      "adb",
      ["reverse", `tcp:${tauriFrontendPort}`, `tcp:${tauriFrontendPort}`],
      { stdio: "inherit" },
    );
    expect(execFileSyncImpl).toHaveBeenNthCalledWith(
      2,
      "adb",
      ["reverse", `tcp:${tauriHmrPort}`, `tcp:${tauriHmrPort}`],
      { stdio: "inherit" },
    );
    expect(result.forwardedPorts).toEqual([tauriFrontendPort, tauriHmrPort]);
    expect(result.viteEnvironment).toMatchObject({
      PATH: "/tmp/bin",
      TAURI_ENV_PLATFORM: "android",
      VITE_HMR_PORT: tauriHmrPort,
      VITE_HOST: desktopViteHost,
      VITE_PORT: tauriFrontendPort,
    });
    expect(Object.hasOwn(result.viteEnvironment, "TAURI_DEV_HOST")).toBe(false);
  });

  it("skips adb reverse and preserves desktop host hints outside Android", () => {
    const execFileSyncImpl = vi.fn();

    const result = prepareTauriDevEnvironment({
      env: {
        PATH: "/tmp/bin",
        TAURI_DEV_HOST: "192.168.0.7",
        TAURI_ENV_PLATFORM: "linux",
      },
      writeLocalProperties: vi.fn(),
      execFileSyncImpl,
    });

    expect(execFileSyncImpl).not.toHaveBeenCalled();
    expect(result.forwardedPorts).toEqual([]);
    expect(result.viteEnvironment).toMatchObject({
      TAURI_DEV_HOST: "192.168.0.7",
    });
  });
});

describe("isAndroidTauriTarget", () => {
  it("matches Android by target triple when platform env is absent", () => {
    expect(
      isAndroidTauriTarget({
        TAURI_ENV_TARGET_TRIPLE: "aarch64-linux-android",
      }),
    ).toBe(true);
  });
});

describe("createTauriViteEnvironment", () => {
  it("keeps desktop port separation for browser-independent Tauri dev", () => {
    expect(
      createTauriViteEnvironment({
        PATH: "/tmp/bin",
      }),
    ).toMatchObject({
      PATH: "/tmp/bin",
      VITE_HMR_PORT: tauriHmrPort,
      VITE_HOST: desktopViteHost,
      VITE_PORT: tauriFrontendPort,
    });
  });
});
