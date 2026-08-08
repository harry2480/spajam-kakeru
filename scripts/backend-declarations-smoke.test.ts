import { describe, expect, it } from "vitest";

import {
  createDeclarationsSmokeSummary,
  verifyDeclarationsSmokeSummary,
} from "./backend-declarations-smoke-support.ts";

describe("verifyDeclarationsSmokeSummary", () => {
  it("returns ok false when probe mismatch is requested", () => {
    const summary = createDeclarationsSmokeSummary({
      bettor: {
        actorId: "22222222-2222-2222-2222-222222222222",
        balance: 1200,
      },
      duplicateActive: {
        ok: false,
        error: {
          functionName: "review_declaration",
          kind: "stable_code",
          stableCode: "duplicate_active_declaration",
        },
      },
      invalidDeadline: {
        ok: false,
        error: {
          functionName: "review_declaration",
          kind: "stable_code",
          stableCode: "invalid_deadline_kind",
        },
      },
      owner: {
        actorId: "11111111-1111-1111-1111-111111111111",
        balance: 1200,
      },
      prePublishCard: {
        ok: false,
        error: {
          declarationId: "33333333-3333-3333-3333-333333333333",
          functionName: "get_declaration_card",
          kind: "stable_code",
          stableCode: "not_found",
        },
      },
      publishedCard: {
        id: "33333333-3333-3333-3333-333333333333",
        status: "open",
        version: 1,
        do_points: 100,
        no_points: 100,
      },
      publishedDeclaration: {
        ok: true,
        code: "published",
      },
      reviewApproved: {
        ok: true,
        code: "approved",
        declarationId: "33333333-3333-3333-3333-333333333333",
      },
      reviewConflict: {
        ok: false,
        error: {
          functionName: "review_declaration",
          kind: "stable_code",
          stableCode: "idempotency_conflict",
        },
      },
      reviewRejected: {
        ok: true,
        code: "unverifiable",
      },
      reviewReplay: {
        ok: true,
        code: "approved",
        declarationId: "33333333-3333-3333-3333-333333333333",
      },
      secondPublish: {
        ok: false,
        error: {
          functionName: "publish_declaration",
          kind: "stable_code",
          stableCode: "invalid_state",
        },
      },
      unauthorizedPublish: {
        ok: false,
        error: {
          functionName: "publish_declaration",
          kind: "stable_code",
          stableCode: "forbidden_owner",
        },
      },
    });

    const result = verifyDeclarationsSmokeSummary(summary, { probeMismatch: true });

    expect(result).toEqual({
      ok: false,
      error: {
        actual: 1,
        expected: 2,
        invariant: "probe_mismatch",
        kind: "smoke_assertion_failed",
      },
    });
  });
});
