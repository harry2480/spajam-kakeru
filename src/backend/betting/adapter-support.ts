import type { MyBet, PlaceBetResponse } from "./contracts.ts";

export type BettingFunctionName = "get_my_bet" | "list_my_bets" | "place_bet";

type PlaceBetStableCode = Extract<PlaceBetResponse, { readonly ok: false }>["code"];

export type BettingAdapterError =
  | {
      readonly details: string;
      readonly functionName: BettingFunctionName;
      readonly kind: "transport_failed";
    }
  | {
      readonly functionName: BettingFunctionName;
      readonly kind: "payload_invalid";
    }
  | {
      readonly functionName: "place_bet";
      readonly kind: "stable_code";
      readonly stableCode: PlaceBetStableCode;
    };

export type BettingResult<T> =
  | {
      readonly ok: true;
      readonly value: T;
    }
  | {
      readonly error: BettingAdapterError;
      readonly ok: false;
    };

export const parsePayload = <T>(
  functionName: BettingFunctionName,
  raw: unknown,
  parser: {
    readonly safeParse: (value: unknown) => { success: true; data: T } | { success: false };
  },
): BettingResult<T> => {
  const parsedPayload = parser.safeParse(raw);

  if (!parsedPayload.success) {
    return {
      ok: false,
      error: {
        functionName,
        kind: "payload_invalid",
      },
    };
  }

  return {
    ok: true,
    value: parsedPayload.data,
  };
};

export const placeBetStableCodeError = (
  stableCode: PlaceBetStableCode,
): {
  readonly error: BettingAdapterError;
  readonly ok: false;
} => ({
  ok: false,
  error: {
    functionName: "place_bet",
    kind: "stable_code",
    stableCode,
  },
});

export const transportFailure = (
  functionName: BettingFunctionName,
  details: string,
): {
  readonly error: BettingAdapterError;
  readonly ok: false;
} => ({
  ok: false,
  error: {
    details,
    functionName,
    kind: "transport_failed",
  },
});

export type { MyBet };
