import { describe, expect, it } from "vitest";

import { createRankingsAdapter } from "./index.ts";

describe("createRankingsAdapter", () => {
  it("maps malformed ranking rows to a typed parser error", async () => {
    const adapter = createRankingsAdapter({
      rankings: {
        async listBettors() {
          return { data: [{ handle: "@yamada", hit_rate: "92" }], error: null };
        },
        async listOwners() {
          throw new Error("listOwners is not part of this test");
        },
      },
    });

    const result = await adapter.listBettorRankings({ limit: 20 });

    expect(result).toEqual({
      ok: false,
      error: { functionName: "list_bettor_rankings", kind: "payload_invalid" },
    });
  });

  it("treats a null result set as an empty ranking rather than a parse failure", async () => {
    const adapter = createRankingsAdapter({
      rankings: {
        async listBettors() {
          throw new Error("listBettors is not part of this test");
        },
        async listOwners() {
          return { data: null, error: null };
        },
      },
    });

    expect(await adapter.listOwnerRankings({ limit: 20 })).toEqual({ ok: true, value: [] });
  });

  it("surfaces transport failures with the function that failed", async () => {
    const adapter = createRankingsAdapter({
      rankings: {
        async listBettors() {
          throw new Error("listBettors is not part of this test");
        },
        async listOwners() {
          return {
            data: null,
            error: { code: null, message: "fetch failed", name: null, status: null },
          };
        },
      },
    });

    expect(await adapter.listOwnerRankings({ limit: 20 })).toEqual({
      ok: false,
      error: {
        details: "fetch failed",
        functionName: "list_owner_rankings",
        kind: "transport_failed",
      },
    });
  });
});
