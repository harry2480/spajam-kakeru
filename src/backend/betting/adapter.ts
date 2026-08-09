import {
  type BettingAdapterError,
  type BettingResult,
  parsePayload,
  placeBetStableCodeError,
  transportFailure,
} from "./adapter-support.ts";
import {
  type MyBet,
  myBetSchema,
  type PlaceBetResponse,
  placeBetResponseSchema,
} from "./contracts.ts";
import type { BettingTransport } from "./transport.ts";

const unwrapPlaceBetResponse = (
  payload: PlaceBetResponse,
): BettingResult<Extract<PlaceBetResponse, { readonly ok: true }>> => {
  if (!payload.ok) {
    return placeBetStableCodeError(payload.code);
  }

  return {
    ok: true,
    value: payload,
  };
};

const myBetListSchema = myBetSchema.array();

export const createBettingAdapter = (transport: BettingTransport) => ({
  async listMyBets(): Promise<BettingResult<readonly MyBet[]>> {
    const myBetsResult = await transport.bets.listAllMine();

    if (myBetsResult.error !== null) {
      return transportFailure("list_my_bets", myBetsResult.error.message);
    }

    return parsePayload("list_my_bets", myBetsResult.data ?? [], myBetListSchema);
  },

  async getMyBet(input: { readonly declarationId: string }): Promise<BettingResult<MyBet | null>> {
    const myBetResult = await transport.bets.listMine({
      declarationId: input.declarationId,
    });

    if (myBetResult.error !== null) {
      return transportFailure("get_my_bet", myBetResult.error.message);
    }

    if (myBetResult.data === null) {
      return {
        ok: true,
        value: null,
      };
    }

    return parsePayload("get_my_bet", myBetResult.data, myBetSchema);
  },

  async placeBet(input: {
    readonly amount: number;
    readonly declarationId: string;
    readonly requestId: string;
    readonly side: string;
  }): Promise<BettingResult<Extract<PlaceBetResponse, { readonly ok: true }>>> {
    const placeBetResult = await transport.mutations.place({
      amount: input.amount,
      declarationId: input.declarationId,
      requestId: input.requestId,
      side: input.side,
    });

    if (placeBetResult.error !== null) {
      return transportFailure("place_bet", placeBetResult.error.message);
    }

    const parsedPayload = parsePayload("place_bet", placeBetResult.data, placeBetResponseSchema);

    if (!parsedPayload.ok) {
      return parsedPayload;
    }

    return unwrapPlaceBetResponse(parsedPayload.value);
  },
});

export type { BettingAdapterError };
