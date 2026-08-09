import { z } from "zod";

export const bettorRankingSchema = z.object({
  handle: z.string().min(1),
  settled_bets: z.number().int(),
  hit_bets: z.number().int(),
  hit_rate: z.number().int(),
});

export const ownerRankingSchema = z.object({
  handle: z.string().min(1),
  settled_declarations: z.number().int(),
  achieved_declarations: z.number().int(),
  achievement_rate: z.number().int(),
  current_streak: z.number().int(),
});

export type BettorRanking = z.infer<typeof bettorRankingSchema>;
export type OwnerRanking = z.infer<typeof ownerRankingSchema>;
