import type { BettingSmokeSummary } from "./backend-betting-smoke-summary.ts";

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

export const verifyBettingSmokeSummary = (
  summary: BettingSmokeSummary,
  options: {
    readonly probeMismatch?: boolean;
  } = {},
):
  | { readonly ok: true; readonly value: BettingSmokeSummary }
  | { readonly ok: false; readonly error: SmokeAssertionFailure } => {
  const checks = [
    ["place_bet_code", "bet_placed", summary.placeBet.code],
    ["place_bet_balance", 1063, summary.bettorBalance],
    ["replay_identity", JSON.stringify(summary.placeBet), JSON.stringify(summary.replayBet)],
    ["my_bet_amount", 137, summary.myBet.amount],
    ["my_bet_side", "do", summary.myBet.side],
    ["owner_bet_hidden", null, summary.ownerMyBet],
    ["self_bet_code", "forbidden_owner", summary.selfBet.error.stableCode],
    ["repeat_bet_code", "already_bet", summary.repeatBet.error.stableCode],
    ["invalid_amount_code", "invalid_amount", summary.invalidAmount.error.stableCode],
    ["invalid_side_code", "invalid_side", summary.invalidSide.error.stableCode],
    ["overbalance_code", "insufficient_balance", summary.overBalance.error.stableCode],
    ["card_do_points", 237, summary.card.do_points],
    ["card_no_points", 100, summary.card.no_points],
    ["card_do_count", 1, summary.card.do_count],
    ["card_no_count", 0, summary.card.no_count],
    ["card_version", 2, summary.card.version],
    ["owner_raw_denied", 403, summary.ownerRawDenied.status],
    ["other_raw_denied", 403, summary.otherRawDenied.status],
  ] as const;

  for (const [invariant, expected, actual] of checks) {
    if (actual !== expected) {
      return fail(invariant, expected, actual);
    }
  }

  if (options.probeMismatch === true) {
    return fail("probe_mismatch", 1064, summary.bettorBalance);
  }

  return {
    ok: true,
    value: summary,
  };
};

export type { SmokeAssertionFailure };
