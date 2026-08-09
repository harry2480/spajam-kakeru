import { runBackendJournalsRealtimeScenario } from "./backend-journals-realtime-scenario.mts";
import { proveTimeoutCleanup } from "./backend-journals-realtime-timeout.mts";

export const runBackendJournalsRealtime = async (
  env: NodeJS.ProcessEnv = process.env,
  options: {
    readonly probeCallbackDisabled?: boolean;
    readonly probeMismatch?: boolean;
    readonly repeat?: number;
  } = {},
): Promise<{ readonly ok: true; readonly summary: Record<string, unknown> }> => {
  const repeat = options.repeat ?? 1;
  const runs: Record<string, unknown>[] = [];

  for (let index = 0; index < repeat; index += 1) {
    runs.push(await runBackendJournalsRealtimeScenario(env, options));
  }

  const timeoutCleanup = await proveTimeoutCleanup(env);
  return {
    ok: true,
    summary: {
      runs,
      timeoutCleanup,
    },
  };
};
