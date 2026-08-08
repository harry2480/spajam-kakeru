import { basename } from "node:path";

import { createClient } from "@supabase/supabase-js";

import { z } from "zod";

export const BACKEND_CONFIG_MISSING_MARKER = "backend_config_missing";
export const BACKEND_CONFIG_INVALID_MARKER = "backend_config_invalid";
export const BACKEND_SMOKE_FAILED_MARKER = "backend_smoke_failed";
export const BACKEND_SMOKE_OK_MARKER = "backend_smoke_ok";

const backendSmokeEnvironmentSchema = z.object({
  VITE_SUPABASE_URL: z.string().url(),
  VITE_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
});

type BackendSmokeConfiguration = {
  readonly publishableKey: string;
  readonly supabaseUrl: string;
};

type BackendSmokeConfigurationError =
  | {
      readonly kind: typeof BACKEND_CONFIG_MISSING_MARKER;
      readonly missingKeys: readonly string[];
    }
  | {
      readonly issues: readonly string[];
      readonly kind: typeof BACKEND_CONFIG_INVALID_MARKER;
    };

type BackendSmokeResult =
  | {
      readonly marker: typeof BACKEND_SMOKE_OK_MARKER;
      readonly ok: true;
    }
  | {
      readonly error:
        | BackendSmokeConfigurationError
        | {
            readonly details: string;
            readonly kind: typeof BACKEND_SMOKE_FAILED_MARKER;
          };
      readonly ok: false;
    };

export const readBackendSmokeConfiguration = (
  env: NodeJS.ProcessEnv,
):
  | {
      readonly ok: true;
      readonly value: BackendSmokeConfiguration;
    }
  | {
      readonly error: BackendSmokeConfigurationError;
      readonly ok: false;
    } => {
  const missingKeys = ["VITE_SUPABASE_URL", "VITE_SUPABASE_PUBLISHABLE_KEY"].filter(
    (key) => env[key] === undefined || env[key] === "",
  );

  if (missingKeys.length > 0) {
    return {
      ok: false,
      error: {
        kind: BACKEND_CONFIG_MISSING_MARKER,
        missingKeys,
      },
    };
  }

  const parsedEnvironment = backendSmokeEnvironmentSchema.safeParse(env);

  if (!parsedEnvironment.success) {
    return {
      ok: false,
      error: {
        kind: BACKEND_CONFIG_INVALID_MARKER,
        issues: parsedEnvironment.error.issues.map((issue) => issue.message),
      },
    };
  }

  return {
    ok: true,
    value: {
      supabaseUrl: parsedEnvironment.data.VITE_SUPABASE_URL,
      publishableKey: parsedEnvironment.data.VITE_SUPABASE_PUBLISHABLE_KEY,
    },
  };
};

export const runBackendSmoke = async (
  env: NodeJS.ProcessEnv = process.env,
): Promise<BackendSmokeResult> => {
  const configurationResult = readBackendSmokeConfiguration(env);

  if (!configurationResult.ok) {
    return {
      ok: false,
      error: configurationResult.error,
    };
  }

  const client = createClient(
    configurationResult.value.supabaseUrl,
    configurationResult.value.publishableKey,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    },
  );

  const { data, error } = await client.rpc("backend_healthcheck");

  if (error !== null) {
    return {
      ok: false,
      error: {
        kind: BACKEND_SMOKE_FAILED_MARKER,
        details: error.message,
      },
    };
  }

  if (data !== "ok") {
    return {
      ok: false,
      error: {
        kind: BACKEND_SMOKE_FAILED_MARKER,
        details: `unexpected_healthcheck_payload:${JSON.stringify(data)}`,
      },
    };
  }

  return {
    ok: true,
    marker: BACKEND_SMOKE_OK_MARKER,
  };
};

export const main = async (): Promise<void> => {
  const result = await runBackendSmoke();

  if (result.ok) {
    console.log(JSON.stringify(result));
    return;
  }

  console.error(JSON.stringify(result));
  process.exitCode = 1;
};

const entrypoint = process.argv[1];

if (entrypoint !== undefined && basename(entrypoint) === "backend-smoke.mts") {
  await main();
}
