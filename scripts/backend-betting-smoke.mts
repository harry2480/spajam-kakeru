import { basename } from "node:path";

import { runBackendBettingSmoke } from "./backend-betting-smoke-runtime.ts";

export type { BettingSmokeResult as SmokeResult } from "./backend-betting-smoke-runtime.ts";
export {
  BETTING_SMOKE_FAILED_MARKER,
  BETTING_SMOKE_OK_MARKER,
  runBackendBettingSmoke,
} from "./backend-betting-smoke-runtime.ts";

export const main = async (): Promise<void> => {
  const result = await runBackendBettingSmoke(process.env, {
    probeMismatch: process.argv.includes("--probe-mismatch"),
  });

  if (result.ok) {
    console.log(JSON.stringify(result));
    return;
  }

  console.error(JSON.stringify(result));
  process.exitCode = 1;
};

const entrypoint = process.argv[1];

if (entrypoint !== undefined && basename(entrypoint) === "backend-betting-smoke.mts") {
  await main();
}
