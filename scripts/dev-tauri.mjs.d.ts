import type { ChildProcess } from "node:child_process";

export declare const tauriFrontendPort: string;
export declare const tauriHmrPort: string;
export declare const desktopViteHost: string;

export function isAndroidTauriTarget(env?: NodeJS.ProcessEnv): boolean;

export function createTauriViteEnvironment(env?: NodeJS.ProcessEnv): NodeJS.ProcessEnv & {
  readonly VITE_HMR_PORT: string;
  readonly VITE_HOST: string;
  readonly VITE_PORT: string;
};

export function ensureAndroidAdbReverse(options?: {
  readonly env?: NodeJS.ProcessEnv;
  readonly execFileSyncImpl?: (
    file: string,
    args: readonly string[],
    options: { readonly stdio: "inherit" },
  ) => unknown;
}): readonly string[];

export function prepareTauriDevEnvironment(options?: {
  readonly env?: NodeJS.ProcessEnv;
  readonly writeLocalProperties?: (options: { readonly env: NodeJS.ProcessEnv }) => void;
  readonly execFileSyncImpl?: (
    file: string,
    args: readonly string[],
    options: { readonly stdio: "inherit" },
  ) => unknown;
}): {
  readonly forwardedPorts: readonly string[];
  readonly viteEnvironment: NodeJS.ProcessEnv & {
    readonly VITE_HMR_PORT: string;
    readonly VITE_HOST: string;
    readonly VITE_PORT: string;
  };
};

export function runTauriFrontendDevServer(options?: {
  readonly env?: NodeJS.ProcessEnv;
  readonly writeLocalProperties?: (options: { readonly env: NodeJS.ProcessEnv }) => void;
  readonly execFileSyncImpl?: (
    file: string,
    args: readonly string[],
    options: { readonly stdio: "inherit" },
  ) => unknown;
  readonly spawnImpl?: (
    command: string,
    args: readonly string[],
    options: {
      readonly env: NodeJS.ProcessEnv;
      readonly shell: true;
      readonly stdio: "inherit";
    },
  ) => ChildProcess;
}): ChildProcess;
