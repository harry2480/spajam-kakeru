import { basename } from "node:path";

import {
  createAuthAdapter,
  createSupabaseAuthClient,
  createSupabaseAuthTransport,
  readAuthConfiguration,
} from "../src/backend/auth/index.ts";
import { createSmokeSummary, verifySmokeSummary } from "./backend-auth-smoke-support.ts";

const AUTH_SMOKE_FAILED_MARKER = "backend_auth_smoke_failed";
const AUTH_SMOKE_OK_MARKER = "backend_auth_smoke_ok";

export type SmokeResult =
  | {
      readonly marker: typeof AUTH_SMOKE_OK_MARKER;
      readonly ok: true;
      readonly summary: ReturnType<typeof createSmokeSummary>;
    }
  | {
      readonly error: Record<string, unknown>;
      readonly marker: typeof AUTH_SMOKE_FAILED_MARKER;
      readonly ok: false;
    };

const unwrap = <T,>(
  result:
    | { readonly ok: true; readonly value: T }
    | { readonly ok: false; readonly error: unknown },
): T => {
  if (!result.ok) {
    throw new Error(JSON.stringify(result.error));
  }

  return result.value;
};

export const runBackendAuthSmoke = async (
  env: NodeJS.ProcessEnv = process.env,
  options: {
    readonly probeMismatch?: boolean;
  } = {},
): Promise<SmokeResult> => {
  const configurationResult = readAuthConfiguration(env);

  if (!configurationResult.ok) {
    return {
      ok: false,
      marker: AUTH_SMOKE_FAILED_MARKER,
      error: configurationResult.error,
    };
  }

  const missingConfig = readAuthConfiguration({});
  const invalidConfig = readAuthConfiguration({
    VITE_SUPABASE_PUBLISHABLE_KEY: configurationResult.value.publishableKey,
    VITE_SUPABASE_URL: "not-a-url",
  });

  const clientA = createSupabaseAuthClient(configurationResult.value);
  const clientARestore = createSupabaseAuthClient(configurationResult.value);
  const clientB = createSupabaseAuthClient(configurationResult.value);
  const clientInvalidRestore = createSupabaseAuthClient(configurationResult.value);
  const clientPublic = createSupabaseAuthClient(configurationResult.value);

  try {
    const adapterA = createAuthAdapter(createSupabaseAuthTransport(clientA));
    const actorA = unwrap(
      await adapterA.ensureAnonymousActor({
        requestId: "82000000-0000-0000-0000-000000000001",
      }),
    );

    const replayBootstrap = await createSupabaseAuthTransport(clientA).rpc.bootstrapPoints({
      p_request_id: "82000000-0000-0000-0000-000000000001",
    });

    const restoreResult = unwrap(
      await createAuthAdapter(createSupabaseAuthTransport(clientARestore)).restoreSession(
        actorA.session,
      ),
    );

    const restoredActor = unwrap(
      await createAuthAdapter(createSupabaseAuthTransport(clientARestore)).ensureAnonymousActor({
        requestId: "82000000-0000-0000-0000-000000000002",
      }),
    );

    const actorB = unwrap(
      await createAuthAdapter(createSupabaseAuthTransport(clientB)).ensureAnonymousActor({
        requestId: "82000000-0000-0000-0000-000000000003",
      }),
    );

    const uniqueHandle = `alpha_${actorA.actorId.slice(0, 8)}`;

    const updatedHandleA = unwrap(
      await adapterA.updateHandle({
        handle: uniqueHandle,
      }),
    );

    const duplicateHandleResult = await createAuthAdapter(
      createSupabaseAuthTransport(clientB),
    ).updateHandle({
      handle: uniqueHandle.toUpperCase(),
    });

    const unauthenticatedBootstrap = await createSupabaseAuthTransport(
      clientPublic,
    ).rpc.bootstrapPoints({
      p_request_id: "82000000-0000-0000-0000-000000000004",
    });

    const malformedPayloadResult = await createAuthAdapter({
      auth: {
        async getSession() {
          return {
            data: {
              session: {
                access_token: actorA.session.accessToken,
                refresh_token: actorA.session.refreshToken,
                user: { id: actorA.actorId },
              },
            },
            error: null,
          };
        },
        async setSession() {
          return {
            data: { session: null },
            error: {
              code: null,
              message: "restore not used",
              name: null,
              status: null,
            },
          };
        },
        async signInAnonymously() {
          return {
            data: { session: null },
            error: {
              code: null,
              message: "sign-in not used",
              name: null,
              status: null,
            },
          };
        },
      },
      rpc: {
        async bootstrapPoints() {
          return {
            data: { ok: true, code: "bootstrapped" },
            error: null,
          };
        },
        async getMyProfile() {
          return {
            data: null,
            error: null,
          };
        },
        async updateMyProfileHandle() {
          return {
            data: null,
            error: null,
          };
        },
      },
    }).ensureAnonymousActor({
      requestId: "82000000-0000-0000-0000-000000000005",
    });

    const invalidRestoreResult = await createAuthAdapter(
      createSupabaseAuthTransport(clientInvalidRestore),
    ).restoreSession({
      accessToken: "invalid-access-token",
      refreshToken: "invalid-refresh-token",
    });

    const summary = createSmokeSummary({
      actorA,
      actorB,
      duplicateHandleResult,
      invalidConfig,
      invalidRestoreResult,
      malformedPayloadResult,
      missingConfig,
      replayBootstrap,
      restoreResult: {
        actorId: restoreResult.actorId,
        session: {
          accessTokenPrefix: restoreResult.session.accessToken.slice(0, 12),
          refreshTokenPrefix: restoreResult.session.refreshToken.slice(0, 6),
        },
      },
      restoredActor,
      unauthenticatedBootstrap,
      uniqueHandle,
      updatedHandleA,
    });

    const verificationResult = verifySmokeSummary(summary, {
      probeMismatch: options.probeMismatch ?? false,
    });

    if (!verificationResult.ok) {
      return {
        ok: false,
        marker: AUTH_SMOKE_FAILED_MARKER,
        error: verificationResult.error,
      };
    }

    return {
      ok: true,
      marker: AUTH_SMOKE_OK_MARKER,
      summary: verificationResult.value,
    };
  } finally {
    await clientA.auth.signOut();
    await clientARestore.auth.signOut();
    await clientB.auth.signOut();
    await clientInvalidRestore.auth.signOut();
    await clientPublic.auth.signOut();
  }
};

export const main = async (): Promise<void> => {
  try {
    const result = await runBackendAuthSmoke(process.env, {
      probeMismatch: process.argv.includes("--probe-mismatch"),
    });

    if (result.ok) {
      console.log(JSON.stringify(result));
      return;
    }

    console.error(JSON.stringify(result));
    process.exitCode = 1;
  } catch (error) {
    const details = error instanceof Error ? error.message : String(error);
    console.error(
      JSON.stringify({
        ok: false,
        marker: AUTH_SMOKE_FAILED_MARKER,
        error: {
          kind: "unexpected_smoke_failure",
          details,
        },
      }),
    );
    process.exitCode = 1;
  }
};

const entrypoint = process.argv[1];

if (entrypoint !== undefined && basename(entrypoint) === "backend-auth-smoke.mts") {
  await main();
}
