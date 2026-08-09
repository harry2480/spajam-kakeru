export type { RankingsAdapterError } from "./adapter.ts";
export { createRankingsAdapter } from "./adapter.ts";
export {
  type BettorRanking,
  bettorRankingSchema,
  type OwnerRanking,
  ownerRankingSchema,
} from "./contracts.ts";
export { createSupabaseRankingsTransport, type RankingsTransport } from "./transport.ts";
