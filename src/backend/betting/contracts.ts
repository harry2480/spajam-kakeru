import { z } from "zod";

const uuidSchema = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);

export const betSides = ["do", "no"] as const;

export const myBetSchema = z.object({
  declaration_id: uuidSchema,
  side: z.enum(betSides),
  amount: z.number().int(),
  created_at: z.string().min(1),
});

export const placeBetResponseSchema = z.discriminatedUnion("ok", [
  z.object({
    ok: z.literal(true),
    code: z.literal("bet_placed"),
    declarationId: uuidSchema,
    side: z.enum(betSides),
    amount: z.number().int(),
    balance: z.number().int(),
    doPoints: z.number().int(),
    noPoints: z.number().int(),
    doCount: z.number().int(),
    noCount: z.number().int(),
    version: z.number().int(),
    transactionId: uuidSchema,
    bettorId: uuidSchema,
  }),
  z.object({
    ok: z.literal(false),
    code: z.enum([
      "already_bet",
      "deadline_expired",
      "declaration_not_found",
      "forbidden_owner",
      "idempotency_conflict",
      "insufficient_balance",
      "invalid_amount",
      "invalid_request",
      "invalid_side",
      "invalid_state",
      "unauthenticated",
    ]),
    declarationId: uuidSchema.nullable(),
    side: z.enum(betSides).nullable(),
    amount: z.number().int().nullable(),
    balance: z.number().int().nullable(),
    doPoints: z.number().int().nullable(),
    noPoints: z.number().int().nullable(),
    doCount: z.number().int().nullable(),
    noCount: z.number().int().nullable(),
    version: z.number().int().nullable(),
    transactionId: uuidSchema.nullable(),
    bettorId: uuidSchema.nullable(),
  }),
]);

export type BetSide = (typeof betSides)[number];
export type MyBet = z.infer<typeof myBetSchema>;
export type PlaceBetResponse = z.infer<typeof placeBetResponseSchema>;
