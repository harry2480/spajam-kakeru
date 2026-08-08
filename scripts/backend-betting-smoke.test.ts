import { describe, expect, it } from "vitest";

import { normalizeUnexpectedBettingSmokeError } from "./backend-betting-smoke-runtime.ts";
import {
  createBettingSmokeSummary,
  parseMalformedBettingSmokeSummaryProbe,
  verifyBettingSmokeSummary,
} from "./backend-betting-smoke-support.ts";

describe("verifyBettingSmokeSummary", () => {
  it("returns ok false when probe mismatch is requested", () => {
    const summary = createBettingSmokeSummary({
      bettorBalance: 1063,
      bettorId: "22222222-2222-4222-8222-222222222222",
      card: {
        body: "今週中にジムへ行く",
        created_at: "2026-08-09T00:00:00Z",
        deadline_kind: "this_sunday_2359_jst",
        do_count: 1,
        do_points: 237,
        due_at: "2026-08-09T14:59:59.999999+00:00",
        id: "33333333-3333-4333-8333-333333333333",
        no_count: 0,
        no_points: 100,
        owner_handle: "user_33333333",
        proof_requirement: "photo_or_document",
        published_at: "2026-08-09T00:00:00Z",
        reviewed_at: "2026-08-09T00:00:00Z",
        status: "open",
        version: 2,
      },
      invalidAmount: {
        ok: false,
        error: {
          functionName: "place_bet",
          kind: "stable_code",
          stableCode: "invalid_amount",
        },
      },
      invalidSide: {
        ok: false,
        error: {
          functionName: "place_bet",
          kind: "stable_code",
          stableCode: "invalid_side",
        },
      },
      myBet: {
        amount: 137,
        created_at: "2026-08-09T00:00:00Z",
        declaration_id: "33333333-3333-4333-8333-333333333333",
        side: "do",
      },
      otherRawDenied: {
        code: "42501",
        message: "permission denied",
        status: 403,
      },
      overBalance: {
        ok: false,
        error: {
          functionName: "place_bet",
          kind: "stable_code",
          stableCode: "insufficient_balance",
        },
      },
      ownerId: "11111111-1111-4111-8111-111111111111",
      ownerMyBet: null,
      ownerRawDenied: {
        code: "42501",
        message: "permission denied",
        status: 403,
      },
      placeBet: {
        amount: 137,
        balance: 1063,
        bettorId: "22222222-2222-4222-8222-222222222222",
        code: "bet_placed",
        declarationId: "33333333-3333-4333-8333-333333333333",
        doCount: 1,
        doPoints: 237,
        noCount: 0,
        noPoints: 100,
        ok: true,
        side: "do",
        transactionId: "44444444-4444-4444-8444-444444444444",
        version: 2,
      },
      replayBet: {
        amount: 137,
        balance: 1063,
        bettorId: "22222222-2222-4222-8222-222222222222",
        code: "bet_placed",
        declarationId: "33333333-3333-4333-8333-333333333333",
        doCount: 1,
        doPoints: 237,
        noCount: 0,
        noPoints: 100,
        ok: true,
        side: "do",
        transactionId: "44444444-4444-4444-8444-444444444444",
        version: 2,
      },
      repeatBet: {
        ok: false,
        error: {
          functionName: "place_bet",
          kind: "stable_code",
          stableCode: "already_bet",
        },
      },
      selfBet: {
        ok: false,
        error: {
          functionName: "place_bet",
          kind: "stable_code",
          stableCode: "forbidden_owner",
        },
      },
    });

    const result = verifyBettingSmokeSummary(summary, { probeMismatch: true });

    expect(result).toEqual({
      ok: false,
      error: {
        actual: 1063,
        expected: 1064,
        invariant: "probe_mismatch",
        kind: "smoke_assertion_failed",
      },
    });
  });

  it("surfaces malformed summary structure through the runtime parser probe", () => {
    const probe = parseMalformedBettingSmokeSummaryProbe();

    expect(probe).toContain("bettorBalance");
    expect(probe).toContain("placeBet.code");
  });

  it("normalizes thrown unexpected failures into machine-readable details", () => {
    expect(normalizeUnexpectedBettingSmokeError(new Error("fetch failed"))).toEqual({
      details: "fetch failed",
      kind: "unexpected_smoke_failure",
    });
    expect(normalizeUnexpectedBettingSmokeError("plain failure")).toEqual({
      details: "plain failure",
      kind: "unexpected_smoke_failure",
    });
  });
});
