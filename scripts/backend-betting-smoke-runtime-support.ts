import type { BettingAdapterError, MyBet } from "../src/backend/betting/index.ts";
import type { DeniedQuery, PlaceBetStableCodeError } from "./backend-betting-smoke-summary.ts";

type PlaceBetAdapterResult =
  | { readonly ok: true; readonly value: unknown }
  | { readonly error: BettingAdapterError; readonly ok: false };

export const unwrap = <T>(
  result:
    | { readonly ok: true; readonly value: T }
    | { readonly ok: false; readonly error: unknown },
): T => {
  if (!result.ok) {
    throw new Error(JSON.stringify(result.error));
  }

  return result.value;
};

export const expectStableCodeError = (result: PlaceBetAdapterResult): PlaceBetStableCodeError => {
  if (result.ok) {
    throw new Error(`expected stable_code error, got ${JSON.stringify(result.value)}`);
  }

  if (result.error.kind !== "stable_code" || result.error.functionName !== "place_bet") {
    throw new Error(`expected place_bet stable_code error, got ${JSON.stringify(result.error)}`);
  }

  return {
    ok: false,
    error: {
      functionName: "place_bet",
      kind: "stable_code",
      stableCode: result.error.stableCode,
    },
  };
};

export const expectDeniedQuery = (queryResult: {
  readonly error: {
    readonly code?: string | null;
    readonly message: string;
  } | null;
  readonly status: number;
}): DeniedQuery => {
  if (queryResult.error?.code === undefined || queryResult.error.code === null) {
    throw new Error(`expected denied query error, got ${JSON.stringify(queryResult)}`);
  }

  return {
    code: queryResult.error.code,
    message: queryResult.error.message,
    status: queryResult.status,
  };
};

export const expectMyBet = (bet: MyBet | null): MyBet => {
  if (bet === null) {
    throw new Error("expected my_bets projection to contain one bet");
  }

  return bet;
};
