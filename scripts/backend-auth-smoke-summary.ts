import type {
  AuthActor,
  AuthAdapterError,
  AuthConfiguration,
  AuthConfigurationError,
  AuthResult,
} from "../src/backend/auth/index.ts";

export type SmokeActorSummary = {
  readonly actorId: string;
  readonly balance: number;
  readonly bootstrapCode: "already_bootstrapped" | "bootstrapped";
  readonly handle: string;
  readonly profileId: string;
  readonly session: {
    readonly accessTokenPrefix: string;
    readonly refreshTokenPrefix: string;
  };
};

export type ReplayBootstrapData = {
  readonly actorId?: unknown;
  readonly grantedPoints?: unknown;
  readonly transactionId?: unknown;
};

type ConfigResult = AuthResult<AuthConfiguration, AuthConfigurationError>;

export type SmokeSummary = {
  readonly actorA: SmokeActorSummary;
  readonly actorB: SmokeActorSummary;
  readonly duplicateHandleResult: AuthResult<AuthActor, AuthAdapterError>;
  readonly invalidConfig: ConfigResult;
  readonly invalidRestoreResult: AuthResult<unknown, AuthAdapterError>;
  readonly malformedPayloadResult: AuthResult<AuthActor, AuthAdapterError>;
  readonly missingConfig: ConfigResult;
  readonly replayBootstrap: {
    readonly data: unknown;
    readonly error: { readonly message: string } | null;
  };
  readonly restoreResult: {
    readonly actorId: string;
    readonly session: {
      readonly accessTokenPrefix: string;
      readonly refreshTokenPrefix: string;
    };
  };
  readonly restoredActor: SmokeActorSummary;
  readonly unauthenticatedBootstrap: {
    readonly data: unknown;
    readonly error: { readonly message: string } | null;
  };
  readonly uniqueHandle: string;
  readonly updatedHandleA: SmokeActorSummary;
};

const summarizeActor = (actor: AuthActor): SmokeActorSummary => ({
  actorId: actor.actorId,
  balance: actor.balance,
  bootstrapCode: actor.bootstrapCode,
  handle: actor.handle,
  profileId: actor.profileId,
  session: {
    accessTokenPrefix: actor.session.accessToken.slice(0, 12),
    refreshTokenPrefix: actor.session.refreshToken.slice(0, 6),
  },
});

export const extractReplayData = (value: unknown): ReplayBootstrapData | null => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }

  return value;
};

export const createSmokeSummary = (input: {
  readonly actorA: AuthActor;
  readonly actorB: AuthActor;
  readonly duplicateHandleResult: AuthResult<AuthActor, AuthAdapterError>;
  readonly invalidConfig: ConfigResult;
  readonly invalidRestoreResult: AuthResult<unknown, AuthAdapterError>;
  readonly malformedPayloadResult: AuthResult<AuthActor, AuthAdapterError>;
  readonly missingConfig: ConfigResult;
  readonly replayBootstrap: {
    readonly data: unknown;
    readonly error: { readonly message: string } | null;
  };
  readonly restoreResult: {
    readonly actorId: string;
    readonly session: {
      readonly accessTokenPrefix: string;
      readonly refreshTokenPrefix: string;
    };
  };
  readonly restoredActor: AuthActor;
  readonly unauthenticatedBootstrap: {
    readonly data: unknown;
    readonly error: { readonly message: string } | null;
  };
  readonly uniqueHandle: string;
  readonly updatedHandleA: AuthActor;
}): SmokeSummary => ({
  actorA: summarizeActor(input.actorA),
  actorB: summarizeActor(input.actorB),
  duplicateHandleResult: input.duplicateHandleResult,
  invalidConfig: input.invalidConfig,
  invalidRestoreResult: input.invalidRestoreResult,
  malformedPayloadResult: input.malformedPayloadResult,
  missingConfig: input.missingConfig,
  replayBootstrap: input.replayBootstrap,
  restoreResult: input.restoreResult,
  restoredActor: summarizeActor(input.restoredActor),
  unauthenticatedBootstrap: input.unauthenticatedBootstrap,
  uniqueHandle: input.uniqueHandle,
  updatedHandleA: summarizeActor(input.updatedHandleA),
});
