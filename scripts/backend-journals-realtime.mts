import { basename } from "node:path";

import { runBackendJournalsRealtime } from "./backend-journals-realtime-runtime.mts";

const readRepeat = (args: readonly string[]): number => {
  const repeatArg = args.find((arg) => arg.startsWith("--repeat="));
  if (repeatArg === undefined) {
    return 1;
  }

  const parsed = Number.parseInt(repeatArg.slice("--repeat=".length), 10);
  if (Number.isNaN(parsed) || parsed < 1) {
    return 1;
  }

  return parsed;
};

export const main = async (): Promise<void> => {
  const result = await runBackendJournalsRealtime(process.env, {
    probeCallbackDisabled: process.argv.includes("--probe-callback-disabled"),
    probeMismatch: process.argv.includes("--probe-mismatch"),
    repeat: readRepeat(process.argv.slice(2)),
  });
  console.log(JSON.stringify(result));
};

const entrypoint = process.argv[1];

if (entrypoint !== undefined && basename(entrypoint) === "backend-journals-realtime.mts") {
  await main();
}
