import type { AuthConfigurationError } from "../src/backend/auth/index.ts";
import { readAuthConfiguration } from "../src/backend/auth/index.ts";
import {
  createBettingSmokeClients,
  executeBettingSmokeScenario,
  signOutBettingSmokeClients,
} from "./backend-betting-smoke-scenario.ts";
import type { createBettingSmokeSummary } from "./backend-betting-smoke-support.ts";

export const BETTING_SMOKE_FAILED_MARKER = "backend_betting_smoke_failed";
export const BETTING_SMOKE_OK_MARKER = "backend_betting_smoke_ok";

export type BettingSmokeResult =
  | {
      readonly marker: typeof BETTING_SMOKE_OK_MARKER;
      readonly ok: true;
      readonly summary: ReturnType<typeof createBettingSmokeSummary>;
    }
  | {
      readonly error: AuthConfigurationError | Record<string, unknown>;
      readonly marker: typeof BETTING_SMOKE_FAILED_MARKER;
      readonly ok: false;
    };

export const normalizeUnexpectedBettingSmokeError = (
  error: unknown,
): {
  readonly details: string;
  readonly kind: "unexpected_smoke_failure";
} => ({
  details: error instanceof Error ? error.message : String(error),
  kind: "unexpected_smoke_failure",
});

export const runBackendBettingSmoke = async (
  env: NodeJS.ProcessEnv = process.env,
  options: { readonly probeMismatch?: boolean } = {},
): Promise<BettingSmokeResult> => {
  const configurationResult = readAuthConfiguration(env);

  if (!configurationResult.ok) {
    return {
      ok: false,
      marker: BETTING_SMOKE_FAILED_MARKER,
      error: configurationResult.error,
    };
  }

  const clients = createBettingSmokeClients(configurationResult.value);

  try {
    try {
      const scenarioResult = await executeBettingSmokeScenario(clients, options);

      if (!scenarioResult.ok) {
        return {
          ok: false,
          marker: BETTING_SMOKE_FAILED_MARKER,
          error: scenarioResult.error,
        };
      }

      return {
        ok: true,
        marker: BETTING_SMOKE_OK_MARKER,
        summary: scenarioResult.summary,
      };
    } catch (error) {
      return {
        ok: false,
        marker: BETTING_SMOKE_FAILED_MARKER,
        error: normalizeUnexpectedBettingSmokeError(error),
      };
    }
  } finally {
    await signOutBettingSmokeClients(clients);
  }
};
