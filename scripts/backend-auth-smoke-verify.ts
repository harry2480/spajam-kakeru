import type { AuthResult } from "../src/backend/auth/index.ts";

import { extractReplayData, type SmokeSummary } from "./backend-auth-smoke-summary.ts";

export type SmokeAssertionFailure = {
  readonly actual: unknown;
  readonly expected: unknown;
  readonly invariant:
    | "actor_a_bootstrap"
    | "actor_a_points"
    | "actor_b_bootstrap"
    | "actor_b_points"
    | "actors_distinct"
    | "duplicate_handle_rejected"
    | "handles_distinct"
    | "invalid_config_rejected"
    | "invalid_restore_rejected"
    | "malformed_payload_rejected"
    | "missing_config_rejected"
    | "probe_mismatch"
    | "replay_actor_match"
    | "replay_grant_semantics"
    | "restore_actor_match"
    | "restore_balance_match"
    | "restore_replay_semantics"
    | "unauthenticated_denied"
    | "updated_handle_normalized";
  readonly kind: "smoke_assertion_failed";
};

const fail = (
  invariant: SmokeAssertionFailure["invariant"],
  expected: unknown,
  actual: unknown,
): SmokeAssertionFailure => ({
  actual,
  expected,
  invariant,
  kind: "smoke_assertion_failed",
});

export const verifySmokeSummary = (
  summary: SmokeSummary,
  options: {
    readonly probeMismatch: boolean;
  },
): AuthResult<SmokeSummary, SmokeAssertionFailure> => {
  if (summary.actorA.actorId === summary.actorB.actorId) {
    return { ok: false, error: fail("actors_distinct", "different actor ids", summary) };
  }
  if (summary.actorA.handle === summary.actorB.handle) {
    return { ok: false, error: fail("handles_distinct", "different default handles", summary) };
  }
  if (summary.actorA.bootstrapCode !== "bootstrapped") {
    return {
      ok: false,
      error: fail("actor_a_bootstrap", "bootstrapped", summary.actorA.bootstrapCode),
    };
  }
  if (summary.actorB.bootstrapCode !== "bootstrapped") {
    return {
      ok: false,
      error: fail("actor_b_bootstrap", "bootstrapped", summary.actorB.bootstrapCode),
    };
  }
  if (summary.actorA.balance !== 1200) {
    return { ok: false, error: fail("actor_a_points", 1200, summary.actorA.balance) };
  }
  if (summary.actorB.balance !== 1200) {
    return { ok: false, error: fail("actor_b_points", 1200, summary.actorB.balance) };
  }
  if (summary.restoreResult.actorId !== summary.actorA.actorId) {
    return {
      ok: false,
      error: fail("restore_actor_match", summary.actorA.actorId, summary.restoreResult.actorId),
    };
  }
  if (summary.restoredActor.actorId !== summary.actorA.actorId) {
    return {
      ok: false,
      error: fail(
        "restore_replay_semantics",
        summary.actorA.actorId,
        summary.restoredActor.actorId,
      ),
    };
  }
  if (summary.restoredActor.balance !== summary.actorA.balance) {
    return {
      ok: false,
      error: fail("restore_balance_match", summary.actorA.balance, summary.restoredActor.balance),
    };
  }
  if (summary.restoredActor.bootstrapCode !== "already_bootstrapped") {
    return {
      ok: false,
      error: fail(
        "restore_replay_semantics",
        "already_bootstrapped",
        summary.restoredActor.bootstrapCode,
      ),
    };
  }
  if (summary.updatedHandleA.handle !== summary.uniqueHandle) {
    return {
      ok: false,
      error: fail("updated_handle_normalized", summary.uniqueHandle, summary.updatedHandleA.handle),
    };
  }

  const replayData = extractReplayData(summary.replayBootstrap.data);
  if (summary.replayBootstrap.error !== null || replayData === null) {
    return {
      ok: false,
      error: fail("replay_grant_semantics", "stored replay payload", summary.replayBootstrap),
    };
  }
  if (replayData.actorId !== summary.actorA.actorId) {
    return {
      ok: false,
      error: fail("replay_actor_match", summary.actorA.actorId, replayData.actorId),
    };
  }
  if (replayData.grantedPoints !== 1200 || typeof replayData.transactionId !== "string") {
    return {
      ok: false,
      error: fail(
        "replay_grant_semantics",
        { grantedPoints: 1200, transactionId: "uuid" },
        replayData,
      ),
    };
  }
  if (
    summary.duplicateHandleResult.ok ||
    summary.duplicateHandleResult.error.kind !== "rpc_stable_code" ||
    summary.duplicateHandleResult.error.functionName !== "update_my_profile_handle" ||
    summary.duplicateHandleResult.error.stableCode !== "handle_taken"
  ) {
    return {
      ok: false,
      error: fail("duplicate_handle_rejected", "handle_taken", summary.duplicateHandleResult),
    };
  }
  if (
    summary.malformedPayloadResult.ok ||
    summary.malformedPayloadResult.error.kind !== "rpc_payload_invalid" ||
    summary.malformedPayloadResult.error.functionName !== "bootstrap_points"
  ) {
    return {
      ok: false,
      error: fail(
        "malformed_payload_rejected",
        "rpc_payload_invalid/bootstrap_points",
        summary.malformedPayloadResult,
      ),
    };
  }
  if (
    summary.invalidRestoreResult.ok ||
    summary.invalidRestoreResult.error.kind !== "auth_session_invalid"
  ) {
    return {
      ok: false,
      error: fail("invalid_restore_rejected", "auth_session_invalid", summary.invalidRestoreResult),
    };
  }
  if (summary.missingConfig.ok || summary.missingConfig.error.kind !== "auth_config_missing") {
    return {
      ok: false,
      error: fail("missing_config_rejected", "auth_config_missing", summary.missingConfig),
    };
  }
  if (summary.invalidConfig.ok || summary.invalidConfig.error.kind !== "auth_config_invalid") {
    return {
      ok: false,
      error: fail("invalid_config_rejected", "auth_config_invalid", summary.invalidConfig),
    };
  }
  if (
    summary.unauthenticatedBootstrap.data !== null ||
    summary.unauthenticatedBootstrap.error === null
  ) {
    return {
      ok: false,
      error: fail(
        "unauthenticated_denied",
        { data: null, error: "present" },
        summary.unauthenticatedBootstrap,
      ),
    };
  }
  if (options.probeMismatch) {
    return { ok: false, error: fail("probe_mismatch", 1201, summary.actorA.balance) };
  }

  return {
    ok: true,
    value: summary,
  };
};
