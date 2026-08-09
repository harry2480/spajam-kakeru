import { describe, expect, it } from "vitest";

import { createBettingAdapter } from "./index.ts";

describe("createBettingAdapter", () => {
  it("maps malformed place_bet payloads to a typed parser error", async () => {
    const adapter = createBettingAdapter({
      bets: {
        async listAllMine() {
          throw new Error("listAllMine is not part of this test");
        },
        async listMine() {
          throw new Error("listMine is not part of this test");
        },
      },
      mutations: {
        async place() {
          return {
            data: {
              ok: true,
              code: "bet_placed",
            },
            error: null,
          };
        },
      },
    });

    const result = await adapter.placeBet({
      declarationId: "96444444-0000-0000-0000-000000000001",
      side: "do",
      amount: 137,
      requestId: "96444444-0000-0000-0000-000000000002",
    });

    expect(result).toEqual({
      ok: false,
      error: {
        functionName: "place_bet",
        kind: "payload_invalid",
      },
    });
  });

  it("surfaces stable betting codes without losing function context", async () => {
    const adapter = createBettingAdapter({
      bets: {
        async listAllMine() {
          throw new Error("listAllMine is not part of this test");
        },
        async listMine() {
          return {
            data: {
              declaration_id: "96444444-0000-0000-0000-000000000010",
              side: "do",
            },
            error: null,
          };
        },
      },
      mutations: {
        async place() {
          return {
            data: {
              ok: false,
              code: "already_bet",
              declarationId: "96444444-0000-0000-0000-000000000010",
              side: "do",
              amount: 137,
              balance: null,
              doPoints: null,
              noPoints: null,
              doCount: null,
              noCount: null,
              version: null,
              transactionId: null,
              bettorId: null,
            },
            error: null,
          };
        },
      },
    });

    const placeResult = await adapter.placeBet({
      declarationId: "96444444-0000-0000-0000-000000000010",
      side: "do",
      amount: 137,
      requestId: "96444444-0000-0000-0000-000000000011",
    });
    const invalidSideResult = await createBettingAdapter({
      bets: {
        async listAllMine() {
          throw new Error("listAllMine is not part of this test");
        },
        async listMine() {
          return {
            data: null,
            error: null,
          };
        },
      },
      mutations: {
        async place() {
          return {
            data: {
              ok: false,
              code: "invalid_side",
              declarationId: "96444444-0000-0000-0000-000000000010",
              side: null,
              amount: null,
              balance: null,
              doPoints: null,
              noPoints: null,
              doCount: null,
              noCount: null,
              version: null,
              transactionId: null,
              bettorId: null,
            },
            error: null,
          };
        },
      },
    }).placeBet({
      declarationId: "96444444-0000-0000-0000-000000000010",
      side: "maybe",
      amount: 50,
      requestId: "96444444-0000-0000-0000-000000000012",
    });
    const myBetResult = await adapter.getMyBet({
      declarationId: "96444444-0000-0000-0000-000000000010",
    });

    expect(placeResult).toEqual({
      ok: false,
      error: {
        functionName: "place_bet",
        kind: "stable_code",
        stableCode: "already_bet",
      },
    });
    expect(invalidSideResult).toEqual({
      ok: false,
      error: {
        functionName: "place_bet",
        kind: "stable_code",
        stableCode: "invalid_side",
      },
    });
    expect(myBetResult).toEqual({
      ok: false,
      error: {
        functionName: "get_my_bet",
        kind: "payload_invalid",
      },
    });
  });
});
