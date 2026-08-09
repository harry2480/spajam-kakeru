import type {
  AuthResult,
  AuthSessionSnapshot,
  BootstrapPointsResponse,
  GetMyProfileResponse,
  UpdateMyProfileHandleResponse,
} from "./contracts.ts";
import type { AuthTransport, AuthTransportSession, RpcFunctionName } from "./transport.ts";

type StableCodeByFunction = {
  readonly bootstrap_points: Extract<BootstrapPointsResponse, { readonly ok: false }>["code"];
  readonly get_my_profile: Extract<GetMyProfileResponse, { readonly ok: false }>["code"];
  readonly update_my_profile_handle: Extract<
    UpdateMyProfileHandleResponse,
    { readonly ok: false }
  >["code"];
};

type SessionFailureReason = "missing_session" | "provider_error";
type SessionFailurePhase = "read" | "restore";

type SupabaseSessionError = {
  readonly code: string | null;
  readonly message: string;
  readonly name: string | null;
  readonly status: number | null;
};

type StableCodeError<TFunctionName extends RpcFunctionName> = {
  readonly functionName: TFunctionName;
  readonly kind: "rpc_stable_code";
  readonly stableCode: StableCodeByFunction[TFunctionName];
};

export type AuthAdapterError =
  | {
      readonly kind: "auth_session_invalid";
      readonly phase: SessionFailurePhase;
      readonly reason: SessionFailureReason;
      readonly supabase: SupabaseSessionError;
    }
  | {
      readonly kind: "auth_session_missing";
    }
  | {
      readonly kind: "auth_sign_in_failed";
      readonly message: string;
    }
  | {
      readonly details: string;
      readonly functionName: RpcFunctionName;
      readonly kind: "rpc_failed";
    }
  | {
      readonly functionName: RpcFunctionName;
      readonly kind: "rpc_payload_invalid";
    }
  | StableCodeError<"bootstrap_points">
  | StableCodeError<"get_my_profile">
  | StableCodeError<"update_my_profile_handle">;

export type RestoredSession = {
  readonly actorId: string;
  readonly session: AuthSessionSnapshot;
};

export const assertNever = (value: never): never => {
  throw new Error(`Unexpected variant: ${JSON.stringify(value)}`);
};

export const sessionSnapshotFromTransport = (
  session: AuthTransportSession,
): AuthSessionSnapshot => ({
  accessToken: session.access_token,
  refreshToken: session.refresh_token,
});

export const createSessionInvalidError = (input: {
  readonly code: string | null;
  readonly message: string;
  readonly name: string | null;
  readonly phase: SessionFailurePhase;
  readonly reason: SessionFailureReason;
  readonly status: number | null;
}): AuthAdapterError => ({
  kind: "auth_session_invalid",
  phase: input.phase,
  reason: input.reason,
  supabase: {
    code: input.code,
    message: input.message,
    name: input.name,
    status: input.status,
  },
});

export const mapSessionError = (input: {
  readonly code: string | null;
  readonly message: string;
  readonly name: string | null;
  readonly phase: SessionFailurePhase;
  readonly status: number | null;
}): AuthAdapterError =>
  createSessionInvalidError({
    code: input.code,
    message: input.message,
    name: input.name,
    phase: input.phase,
    reason: "provider_error",
    status: input.status,
  });

export const parseRpcPayload = <T>(
  functionName: RpcFunctionName,
  raw: unknown,
  parser: {
    readonly safeParse: (value: unknown) => { success: true; data: T } | { success: false };
  },
): AuthResult<T, AuthAdapterError> => {
  const parsedPayload = parser.safeParse(raw);

  if (!parsedPayload.success) {
    return {
      ok: false,
      error: {
        functionName,
        kind: "rpc_payload_invalid",
      },
    };
  }

  return {
    ok: true,
    value: parsedPayload.data,
  };
};

export const readExistingSession = async (
  transport: AuthTransport,
): Promise<AuthResult<AuthTransportSession | null, AuthAdapterError>> => {
  const sessionResult = await transport.auth.getSession();

  if (sessionResult.error !== null) {
    return {
      ok: false,
      error: mapSessionError({
        code: sessionResult.error.code,
        message: sessionResult.error.message,
        name: sessionResult.error.name,
        phase: "read",
        status: sessionResult.error.status,
      }),
    };
  }

  return {
    ok: true,
    value: sessionResult.data.session,
  };
};

export const ensureSession = async (
  transport: AuthTransport,
): Promise<AuthResult<AuthTransportSession, AuthAdapterError>> => {
  const existingSessionResult = await readExistingSession(transport);

  if (!existingSessionResult.ok) {
    return existingSessionResult;
  }

  if (existingSessionResult.value !== null) {
    return {
      ok: true,
      value: existingSessionResult.value,
    };
  }

  const signInResult = await transport.auth.signInAnonymously();

  if (signInResult.error !== null) {
    return {
      ok: false,
      error: {
        kind: "auth_sign_in_failed",
        message: signInResult.error.message,
      },
    };
  }

  if (signInResult.data.session === null) {
    return {
      ok: false,
      error: {
        kind: "auth_sign_in_failed",
        message: "anonymous sign-in returned no session",
      },
    };
  }

  return {
    ok: true,
    value: signInResult.data.session,
  };
};

export const stableCodeError = <TFunctionName extends RpcFunctionName>(
  functionName: TFunctionName,
  stableCode: StableCodeByFunction[TFunctionName],
): {
  readonly error: StableCodeError<TFunctionName>;
  readonly ok: false;
} => ({
  ok: false,
  error: {
    kind: "rpc_stable_code",
    functionName,
    stableCode,
  },
});
