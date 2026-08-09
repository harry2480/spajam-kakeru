import {
  type AuthAdapterError,
  assertNever,
  createSessionInvalidError,
  ensureSession,
  mapSessionError,
  parseRpcPayload,
  type RestoredSession,
  readExistingSession,
  sessionSnapshotFromTransport,
  stableCodeError,
} from "./adapter-support.ts";
import {
  type AuthActor,
  type AuthResult,
  type AuthSessionSnapshot,
  bootstrapPointsResponseSchema,
  getMyProfileResponseSchema,
  updateMyProfileHandleResponseSchema,
} from "./contracts.ts";
import type { AuthTransport } from "./transport.ts";

export const createAuthAdapter = (transport: AuthTransport) => ({
  async restoreSession(
    snapshot: AuthSessionSnapshot,
  ): Promise<AuthResult<RestoredSession, AuthAdapterError>> {
    const sessionResult = await transport.auth.setSession({
      access_token: snapshot.accessToken,
      refresh_token: snapshot.refreshToken,
    });

    if (sessionResult.error !== null) {
      return {
        ok: false,
        error: mapSessionError({
          code: sessionResult.error.code,
          message: sessionResult.error.message,
          name: sessionResult.error.name,
          phase: "restore",
          status: sessionResult.error.status,
        }),
      };
    }

    if (sessionResult.data.session === null) {
      return {
        ok: false,
        error: createSessionInvalidError({
          code: null,
          message: "Supabase returned no session during restore",
          name: null,
          phase: "restore",
          reason: "missing_session",
          status: null,
        }),
      };
    }

    return {
      ok: true,
      value: {
        actorId: sessionResult.data.session.user.id,
        session: sessionSnapshotFromTransport(sessionResult.data.session),
      },
    };
  },

  async ensureAnonymousActor(input: {
    readonly requestId: string;
  }): Promise<AuthResult<AuthActor, AuthAdapterError>> {
    const sessionResult = await ensureSession(transport);

    if (!sessionResult.ok) {
      return sessionResult;
    }

    const bootstrapRpcResult = await transport.rpc.bootstrapPoints({
      p_request_id: input.requestId,
    });

    if (bootstrapRpcResult.error !== null) {
      return {
        ok: false,
        error: {
          kind: "rpc_failed",
          functionName: "bootstrap_points",
          details: bootstrapRpcResult.error.message,
        },
      };
    }

    const bootstrapPayloadResult = parseRpcPayload(
      "bootstrap_points",
      bootstrapRpcResult.data,
      bootstrapPointsResponseSchema,
    );

    if (!bootstrapPayloadResult.ok) {
      return bootstrapPayloadResult;
    }

    switch (bootstrapPayloadResult.value.ok) {
      case false:
        return stableCodeError("bootstrap_points", bootstrapPayloadResult.value.code);
      case true:
        break;
      default:
        return assertNever(bootstrapPayloadResult.value);
    }

    const profileRpcResult = await transport.rpc.getMyProfile();

    if (profileRpcResult.error !== null) {
      return {
        ok: false,
        error: {
          kind: "rpc_failed",
          functionName: "get_my_profile",
          details: profileRpcResult.error.message,
        },
      };
    }

    const profilePayloadResult = parseRpcPayload(
      "get_my_profile",
      profileRpcResult.data,
      getMyProfileResponseSchema,
    );

    if (!profilePayloadResult.ok) {
      return profilePayloadResult;
    }

    switch (profilePayloadResult.value.ok) {
      case false:
        return stableCodeError("get_my_profile", profilePayloadResult.value.code);
      case true:
        return {
          ok: true,
          value: {
            actorId: profilePayloadResult.value.actorId,
            balance: profilePayloadResult.value.balance,
            bootstrapCode: bootstrapPayloadResult.value.code,
            handle: profilePayloadResult.value.handle,
            profileId: profilePayloadResult.value.profileId,
            session: sessionSnapshotFromTransport(sessionResult.value),
          },
        };
      default:
        return assertNever(profilePayloadResult.value);
    }
  },

  async updateHandle(input: {
    readonly handle: string;
  }): Promise<AuthResult<AuthActor, AuthAdapterError>> {
    const sessionResult = await readExistingSession(transport);

    if (!sessionResult.ok) {
      return sessionResult;
    }

    if (sessionResult.value === null) {
      return {
        ok: false,
        error: {
          kind: "auth_session_missing",
        },
      };
    }

    const updateRpcResult = await transport.rpc.updateMyProfileHandle({
      p_handle: input.handle,
    });

    if (updateRpcResult.error !== null) {
      return {
        ok: false,
        error: {
          kind: "rpc_failed",
          functionName: "update_my_profile_handle",
          details: updateRpcResult.error.message,
        },
      };
    }

    const updatePayloadResult = parseRpcPayload(
      "update_my_profile_handle",
      updateRpcResult.data,
      updateMyProfileHandleResponseSchema,
    );

    if (!updatePayloadResult.ok) {
      return updatePayloadResult;
    }

    switch (updatePayloadResult.value.ok) {
      case false:
        return stableCodeError("update_my_profile_handle", updatePayloadResult.value.code);
      case true:
        return {
          ok: true,
          value: {
            actorId: updatePayloadResult.value.actorId,
            balance: updatePayloadResult.value.balance,
            bootstrapCode: "already_bootstrapped",
            handle: updatePayloadResult.value.handle,
            profileId: updatePayloadResult.value.profileId,
            session: sessionSnapshotFromTransport(sessionResult.value),
          },
        };
      default:
        return assertNever(updatePayloadResult.value);
    }
  },
});
