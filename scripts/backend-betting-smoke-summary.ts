import { z } from "zod";

import type { BettingAdapterError, MyBet, PlaceBetResponse } from "../src/backend/betting/index.ts";
import { myBetSchema } from "../src/backend/betting/index.ts";
import type { DeclarationCard } from "../src/backend/declarations/index.ts";
import { declarationCardSchema } from "../src/backend/declarations/index.ts";

const uuidSchema = z.string().uuid();

const placeBetSuccessSchema = z.object({
  ok: z.literal(true),
  code: z.literal("bet_placed"),
  declarationId: uuidSchema,
  side: z.enum(["do", "no"]),
  amount: z.number().int(),
  balance: z.number().int(),
  doPoints: z.number().int(),
  noPoints: z.number().int(),
  doCount: z.number().int(),
  noCount: z.number().int(),
  version: z.number().int(),
  transactionId: uuidSchema,
  bettorId: uuidSchema,
});

const placeBetStableCodeSchema = z.enum([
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
]);

const stableCodeErrorSchema = z.object({
  ok: z.literal(false),
  error: z.object({
    functionName: z.literal("place_bet"),
    kind: z.literal("stable_code"),
    stableCode: placeBetStableCodeSchema,
  }),
});

const deniedQuerySchema = z.object({
  code: z.string().min(1),
  message: z.string().min(1),
  status: z.number().int(),
});

const bettingSmokeSummarySchema = z.object({
  bettorBalance: z.number().int(),
  bettorId: uuidSchema,
  card: declarationCardSchema,
  invalidAmount: stableCodeErrorSchema,
  invalidSide: stableCodeErrorSchema,
  myBet: myBetSchema,
  otherRawDenied: deniedQuerySchema,
  overBalance: stableCodeErrorSchema,
  ownerId: uuidSchema,
  ownerMyBet: myBetSchema.nullable(),
  ownerRawDenied: deniedQuerySchema,
  placeBet: placeBetSuccessSchema,
  replayBet: placeBetSuccessSchema,
  repeatBet: stableCodeErrorSchema,
  selfBet: stableCodeErrorSchema,
});

export type PlaceBetSuccess = Extract<PlaceBetResponse, { readonly ok: true }>;
export type PlaceBetStableCodeError = {
  readonly ok: false;
  readonly error: Extract<
    BettingAdapterError,
    { readonly functionName: "place_bet"; readonly kind: "stable_code" }
  >;
};
export type DeniedQuery = z.infer<typeof deniedQuerySchema>;
export type BettingSmokeSummary = {
  readonly bettorBalance: number;
  readonly bettorId: string;
  readonly card: DeclarationCard;
  readonly invalidAmount: PlaceBetStableCodeError;
  readonly invalidSide: PlaceBetStableCodeError;
  readonly myBet: MyBet;
  readonly otherRawDenied: DeniedQuery;
  readonly overBalance: PlaceBetStableCodeError;
  readonly ownerId: string;
  readonly ownerMyBet: MyBet | null;
  readonly ownerRawDenied: DeniedQuery;
  readonly placeBet: PlaceBetSuccess;
  readonly replayBet: PlaceBetSuccess;
  readonly repeatBet: PlaceBetStableCodeError;
  readonly selfBet: PlaceBetStableCodeError;
};

export const createBettingSmokeSummary = (summary: BettingSmokeSummary): BettingSmokeSummary =>
  bettingSmokeSummarySchema.parse(summary);

export const parseMalformedBettingSmokeSummaryProbe = (): string => {
  const parsedSummary = bettingSmokeSummarySchema.safeParse({
    bettorBalance: "1063",
    bettorId: "not-a-uuid",
    placeBet: {
      ok: true,
      code: "wrong_code",
    },
  });

  if (parsedSummary.success) {
    throw new Error("malformed betting smoke summary unexpectedly parsed");
  }

  return parsedSummary.error.issues
    .map((issue) => `${issue.path.join(".") || "root"}:${issue.message}`)
    .join(" | ");
};
