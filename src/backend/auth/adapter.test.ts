import { describe, expect, it } from "vitest";

import { stableCodeError } from "./adapter-support.ts";
import { AUTH_CONFIG_MISSING_MARKER, createAuthAdapter, readAuthConfiguration } from "./index.ts";

describe("readAuthConfiguration", () => {
  it("returns auth_config_missing when public Supabase env is absent", () => {
    const result = readAuthConfiguration({});

    expect(result).toEqual({
      ok: false,
      error: {
        kind: AUTH_CONFIG_MISSING_MARKER,
        missingKeys: ["VITE_SUPABASE_URL", "VITE_SUPABASE_PUBLISHABLE_KEY"],
      },
    });
  });
});

describe("createAuthAdapter", () => {
  it("maps restore provider failures to a structured auth_session_invalid variant", async () => {
    const adapter = createAuthAdapter({
      auth: {
        async getSession() {
          throw new Error("getSession is not part of this test");
        },
        async setSession() {
          return {
            data: { session: null },
            error: {
              code: null,
              message: "Auth session missing!",
              name: "AuthApiError",
              status: 400,
            },
          };
        },
        async signInAnonymously() {
          throw new Error("signInAnonymously is not part of this test");
        },
      },
      rpc: {
        async bootstrapPoints() {
          throw new Error("bootstrapPoints is not part of this test");
        },
        async getMyProfile() {
          throw new Error("getMyProfile is not part of this test");
        },
        async updateMyProfileHandle() {
          throw new Error("updateMyProfileHandle is not part of this test");
        },
      },
    });

    const result = await adapter.restoreSession({
      accessToken: "stale-access-token",
      refreshToken: "stale-refresh-token",
    });

    expect(result).toEqual({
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
    });
  });

  it("correlates stable codes to each rpc function name", () => {
    const bootstrapError = stableCodeError("bootstrap_points", "unauthenticated");
    const profileError = stableCodeError("get_my_profile", "unauthenticated");
    const updateError = stableCodeError("update_my_profile_handle", "handle_taken");

    const bootstrapCode:
      | "idempotency_conflict"
      | "invalid_request"
      | "not_anonymous"
      | "treasury_exhausted"
      | "unauthenticated" = bootstrapError.error.stableCode;
    const profileCode: "unauthenticated" = profileError.error.stableCode;
    const updateCode: "handle_taken" | "invalid_handle" | "unauthenticated" =
      updateError.error.stableCode;

    expect(bootstrapCode).toBe("unauthenticated");
    expect(profileCode).toBe("unauthenticated");
    expect(updateCode).toBe("handle_taken");
  });

  it("signs in anonymously only when no session exists and returns the typed actor snapshot", async () => {
    let anonymousSignInCount = 0;

    const adapter = createAuthAdapter({
      auth: {
        async getSession() {
          return {
            data: { session: null },
            error: null,
          };
        },
        async setSession() {
          throw new Error("restoreSession is not part of this test");
        },
        async signInAnonymously() {
          anonymousSignInCount += 1;

          return {
            data: {
              session: {
                access_token: "access-token",
                refresh_token: "refresh-token",
                user: { id: "11111111-0000-0000-0000-0000000000a1" },
              },
            },
            error: null,
          };
        },
      },
      rpc: {
        async bootstrapPoints(args: { readonly p_request_id: string }) {
          expect(args).toEqual({ p_request_id: "81000000-0000-0000-0000-000000000001" });

          return {
            data: {
              ok: true,
              code: "bootstrapped",
              requestId: "81000000-0000-0000-0000-000000000001",
              actorId: "11111111-0000-0000-0000-0000000000a1",
              profileId: "11111111-0000-0000-0000-0000000000a1",
              accountId: "21111111-0000-0000-0000-0000000000a1",
              transactionId: "31111111-0000-0000-0000-0000000000a1",
              balance: 1200,
              grantedPoints: 1200,
              houseBalance: 999998800,
            },
            error: null,
          };
        },
        async getMyProfile() {
          return {
            data: {
              ok: true,
              code: "profile_loaded",
              actorId: "11111111-0000-0000-0000-0000000000a1",
              profileId: "11111111-0000-0000-0000-0000000000a1",
              handle: "user_11111111",
              balance: 1200,
              createdAt: "2026-08-09T00:00:00Z",
            },
            error: null,
          };
        },
        async updateMyProfileHandle() {
          throw new Error("updateMyProfileHandle is not part of this test");
        },
      },
    });

    const result = await adapter.ensureAnonymousActor({
      requestId: "81000000-0000-0000-0000-000000000001",
    });

    expect(result).toEqual({
      ok: true,
      value: {
        actorId: "11111111-0000-0000-0000-0000000000a1",
        balance: 1200,
        bootstrapCode: "bootstrapped",
        handle: "user_11111111",
        profileId: "11111111-0000-0000-0000-0000000000a1",
        session: {
          accessToken: "access-token",
          refreshToken: "refresh-token",
        },
      },
    });
    expect(anonymousSignInCount).toBe(1);
  });

  it("maps malformed bootstrap payloads to a typed parser error", async () => {
    const adapter = createAuthAdapter({
      auth: {
        async getSession() {
          return {
            data: {
              session: {
                access_token: "access-token",
                refresh_token: "refresh-token",
                user: { id: "11111111-0000-0000-0000-0000000000a1" },
              },
            },
            error: null,
          };
        },
        async setSession() {
          throw new Error("restoreSession is not part of this test");
        },
        async signInAnonymously() {
          throw new Error("signInAnonymously should not run when a session already exists");
        },
      },
      rpc: {
        async bootstrapPoints() {
          return {
            data: {
              ok: true,
              code: "bootstrapped",
              requestId: "81000000-0000-0000-0000-000000000001",
            },
            error: null,
          };
        },
        async getMyProfile() {
          throw new Error("getMyProfile should not run after malformed bootstrap payloads");
        },
        async updateMyProfileHandle() {
          throw new Error("updateMyProfileHandle is not part of this test");
        },
      },
    });

    const result = await adapter.ensureAnonymousActor({
      requestId: "81000000-0000-0000-0000-000000000001",
    });

    expect(result).toEqual({
      ok: false,
      error: {
        functionName: "bootstrap_points",
        kind: "rpc_payload_invalid",
      },
    });
  });
});
