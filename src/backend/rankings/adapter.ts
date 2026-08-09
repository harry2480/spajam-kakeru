import {
  parsePayload,
  type RankingsAdapterError,
  type RankingsResult,
  transportFailure,
} from "./adapter-support.ts";
import {
  type BettorRanking,
  bettorRankingSchema,
  type OwnerRanking,
  ownerRankingSchema,
} from "./contracts.ts";
import type { RankingsTransport } from "./transport.ts";

const bettorRankingListSchema = bettorRankingSchema.array();
const ownerRankingListSchema = ownerRankingSchema.array();

export const createRankingsAdapter = (transport: RankingsTransport) => ({
  async listBettorRankings(input: {
    readonly limit: number;
  }): Promise<RankingsResult<readonly BettorRanking[]>> {
    const listResult = await transport.rankings.listBettors({ limit: input.limit });

    if (listResult.error !== null) {
      return transportFailure("list_bettor_rankings", listResult.error.message);
    }

    return parsePayload("list_bettor_rankings", listResult.data ?? [], bettorRankingListSchema);
  },

  async listOwnerRankings(input: {
    readonly limit: number;
  }): Promise<RankingsResult<readonly OwnerRanking[]>> {
    const listResult = await transport.rankings.listOwners({ limit: input.limit });

    if (listResult.error !== null) {
      return transportFailure("list_owner_rankings", listResult.error.message);
    }

    return parsePayload("list_owner_rankings", listResult.data ?? [], ownerRankingListSchema);
  },
});

export type { RankingsAdapterError };
