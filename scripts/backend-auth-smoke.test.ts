import { describe, expect, it } from "vitest";

import type { AuthActor } from "../src/backend/auth/index.ts";
import { createSmokeSummary, verifySmokeSummary } from "./backend-auth-smoke-support.ts";

const createActor = (input: {
  readonly actorId: string;
  readonly bootstrapCode: "already_bootstrapped" | "bootstrapped";
  readonly handle: string;
}): AuthActor => ({
  actorId: input.actorId,
  balance: 1200,
  bootstrapCode: input.bootstrapCode,
  handle: input.handle,
  profileId: input.actorId,
  session: {
    accessToken: `token-${input.actorId}`,
    refreshToken: `refresh-${input.actorId}`,
  },
});

describe("verifySmokeSummary", () => {
  it("returns ok false when probe mismatch is requested", () => {
    const actorA = createActor({
      actorId: "11111111-1111-1111-1111-111111111111",
      bootstrapCode: "bootstrapped",
      handle: "user_11111111",
    });
    const summary = createSmokeSummary({
      actorA,
      actorB: createActor({
        actorId: "22222222-2222-2222-2222-222222222222",
        bootstrapCode: "bootstrapped",
        handle: "user_22222222",
      }),
      duplicateHandleResult: {
        ok: false,
        error: {
          kind: "rpc_stable_code",
          functionName: "update_my_profile_handle",
          stableCode: "handle_taken",
        },
      },
      invalidConfig: { ok: false, error: { kind: "auth_config_invalid", issues: ["Invalid URL"] } },
      invalidRestoreResult: {
        ok: false,
        error: {
          kind: "auth_session_invalid",
          phase: "restore",
          reason: "provider_error",
          supabase: {
            code: null,
            message: "Auth session missing!",
            name: "AuthApiError",
            status: 400,
          },
        },
      },
      malformedPayloadResult: {
        ok: false,
        error: { kind: "rpc_payload_invalid", functionName: "bootstrap_points" },
      },
      missingConfig: {
        ok: false,
        error: {
          kind: "auth_config_missing",
          missingKeys: ["VITE_SUPABASE_URL", "VITE_SUPABASE_PUBLISHABLE_KEY"],
        },
      },
      replayBootstrap: {
        data: {
          actorId: actorA.actorId,
          grantedPoints: 1200,
          transactionId: "33333333-3333-3333-3333-333333333333",
        },
        error: null,
      },
      restoreResult: {
        actorId: actorA.actorId,
        session: { accessTokenPrefix: "token-111111", refreshTokenPrefix: "refresh" },
      },
      restoredActor: { ...actorA, bootstrapCode: "already_bootstrapped" },
      unauthenticatedBootstrap: { data: null, error: { message: "permission denied" } },
      uniqueHandle: "alpha_11111111",
      updatedHandleA: {
        ...actorA,
        bootstrapCode: "already_bootstrapped",
        handle: "alpha_11111111",
      },
    });

    const result = verifySmokeSummary(summary, { probeMismatch: true });

    expect(result).toEqual({
      ok: false,
      error: {
        actual: 1200,
        expected: 1201,
        invariant: "probe_mismatch",
        kind: "smoke_assertion_failed",
      },
    });
  });
});
