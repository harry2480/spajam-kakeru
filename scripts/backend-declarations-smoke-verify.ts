import type { DeclarationsSmokeSummary } from "./backend-declarations-smoke-summary.ts";

type SmokeAssertionFailure = {
  readonly actual: unknown;
  readonly expected: unknown;
  readonly invariant: string;
  readonly kind: "smoke_assertion_failed";
};

const fail = (invariant: string, expected: unknown, actual: unknown) => ({
  ok: false as const,
  error: {
    actual,
    expected,
    invariant,
    kind: "smoke_assertion_failed" as const,
  },
});

const getStableCode = (value: unknown): string | null => {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const error = "error" in value ? value.error : null;

  if (typeof error !== "object" || error === null || !("stableCode" in error)) {
    return null;
  }

  return typeof error.stableCode === "string" ? error.stableCode : null;
};

export const verifyDeclarationsSmokeSummary = (
  summary: DeclarationsSmokeSummary,
  options: {
    readonly probeMismatch?: boolean;
  } = {},
):
  | { readonly ok: true; readonly value: DeclarationsSmokeSummary }
  | { readonly ok: false; readonly error: SmokeAssertionFailure } => {
  const checks = [
    ["review_approved_code", "approved", (summary.reviewApproved as { code?: unknown }).code],
    [
      "review_replay_identity",
      JSON.stringify(summary.reviewApproved),
      JSON.stringify(summary.reviewReplay),
    ],
    ["pre_publish_invisible", "not_found", getStableCode(summary.prePublishCard)],
    ["review_conflict_code", "idempotency_conflict", getStableCode(summary.reviewConflict)],
    ["review_rejected_code", "unverifiable", (summary.reviewRejected as { code?: unknown }).code],
    ["invalid_deadline_code", "invalid_deadline_kind", getStableCode(summary.invalidDeadline)],
    ["unauthorized_publish_code", "forbidden_owner", getStableCode(summary.unauthorizedPublish)],
    ["publish_code", "published", (summary.publishedDeclaration as { code?: unknown }).code],
    ["published_card_status", "open", (summary.publishedCard as { status?: unknown }).status],
    ["published_card_version", 1, (summary.publishedCard as { version?: unknown }).version],
    ["published_card_do_points", 100, (summary.publishedCard as { do_points?: unknown }).do_points],
    ["published_card_no_points", 100, (summary.publishedCard as { no_points?: unknown }).no_points],
    ["second_publish_code", "invalid_state", getStableCode(summary.secondPublish)],
    [
      "duplicate_active_code",
      "duplicate_active_declaration",
      getStableCode(summary.duplicateActive),
    ],
  ] as const;

  for (const [invariant, expected, actual] of checks) {
    if (actual !== expected) {
      return fail(invariant, expected, actual);
    }
  }

  if (options.probeMismatch === true) {
    return fail(
      "probe_mismatch",
      2,
      (summary.publishedCard as { version?: unknown }).version ?? null,
    );
  }

  return {
    ok: true,
    value: summary,
  };
};

export type { SmokeAssertionFailure };
