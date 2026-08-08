import { execFileSync, spawn } from "node:child_process";
import { basename } from "node:path";

import { writeAndroidLocalProperties } from "./android-write-local-properties.mjs";

export const tauriFrontendPort = "1421";
export const tauriHmrPort = "1422";
export const desktopViteHost = "127.0.0.1";

export const isAndroidTauriTarget = (env = process.env) => {
  return (
    env.TAURI_ENV_PLATFORM === "android" ||
    env.TAURI_ENV_TARGET_TRIPLE?.includes("android") === true
  );
};

export const createTauriViteEnvironment = (env = process.env) => {
  const nextEnvironment = {
    ...env,
    VITE_HOST: desktopViteHost,
    VITE_PORT: tauriFrontendPort,
    VITE_HMR_PORT: tauriHmrPort,
  };

  if (isAndroidTauriTarget(env)) {
    delete nextEnvironment.TAURI_DEV_HOST;
  }

  return nextEnvironment;
};

export const ensureAndroidAdbReverse = ({
  env = process.env,
  execFileSyncImpl = execFileSync,
} = {}) => {
  if (!isAndroidTauriTarget(env)) {
    return [];
  }

  const adbCommand = env.ADB ?? "adb";
  const forwardedPorts = [tauriFrontendPort, tauriHmrPort];

  for (const port of forwardedPorts) {
    execFileSyncImpl(adbCommand, ["reverse", `tcp:${port}`, `tcp:${port}`], {
      stdio: "inherit",
    });
  }

  return forwardedPorts;
};

export const prepareTauriDevEnvironment = ({
  env = process.env,
  writeLocalProperties = writeAndroidLocalProperties,
  execFileSyncImpl = execFileSync,
} = {}) => {
  writeLocalProperties({ env });
  const forwardedPorts = ensureAndroidAdbReverse({ env, execFileSyncImpl });
  const viteEnvironment = createTauriViteEnvironment(env);

  return {
    forwardedPorts,
    viteEnvironment,
  };
};

export const runTauriFrontendDevServer = ({
  env = process.env,
  writeLocalProperties = writeAndroidLocalProperties,
  execFileSyncImpl = execFileSync,
  spawnImpl = spawn,
} = {}) => {
  const { viteEnvironment } = prepareTauriDevEnvironment({
    env,
    writeLocalProperties,
    execFileSyncImpl,
  });

  const child = spawnImpl("vite", [], {
    env: viteEnvironment,
    shell: true,
    stdio: "inherit",
  });

  child.on("exit", (code, signal) => {
    if (signal !== null) {
      process.kill(process.pid, signal);
      return;
    }

    process.exit(code ?? 0);
  });

  child.on("error", (error) => {
    throw error;
  });

  return child;
};

const entrypoint = process.argv[1];

if (entrypoint !== undefined && basename(entrypoint) === "dev-tauri.mjs") {
  runTauriFrontendDevServer();
}
