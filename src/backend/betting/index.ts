export type { BettingAdapterError } from "./adapter.ts";
export { createBettingAdapter } from "./adapter.ts";
export {
  type BetSide,
  betSides,
  type MyBet,
  myBetSchema,
  type PlaceBetResponse,
  placeBetResponseSchema,
} from "./contracts.ts";
export {
  type BettingTransport,
  createSupabaseBettingClient,
  createSupabaseBettingTransport,
} from "./transport.ts";
