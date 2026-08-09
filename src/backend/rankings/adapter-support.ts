export type RankingsFunctionName = "list_bettor_rankings" | "list_owner_rankings";

export type RankingsAdapterError =
  | {
      readonly details: string;
      readonly functionName: RankingsFunctionName;
      readonly kind: "transport_failed";
    }
  | {
      readonly functionName: RankingsFunctionName;
      readonly kind: "payload_invalid";
    };

export type RankingsResult<T> =
  | {
      readonly ok: true;
      readonly value: T;
    }
  | {
      readonly error: RankingsAdapterError;
      readonly ok: false;
    };

export const parsePayload = <T>(
  functionName: RankingsFunctionName,
  raw: unknown,
  parser: {
    readonly safeParse: (value: unknown) => { success: true; data: T } | { success: false };
  },
): RankingsResult<T> => {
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

export const transportFailure = (
  functionName: RankingsFunctionName,
  details: string,
): {
  readonly error: RankingsAdapterError;
  readonly ok: false;
} => ({
  ok: false,
  error: {
    details,
    functionName,
    kind: "transport_failed",
  },
});
