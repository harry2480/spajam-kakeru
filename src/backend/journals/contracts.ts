import { z } from "zod";

const uuidSchema = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);

const journalDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const journalReactionKinds = ["cheer", "doubt", "free", "trust"] as const;

const visibleDeclarationStatuses = ["open", "evidence_submitted", "settled"] as const;

export const declarationJournalSchema = z.object({
  id: uuidSchema,
  declaration_id: uuidSchema,
  owner_handle: z.string().min(1),
  body: z.string().min(1).max(500),
  created_at: z.string().min(1),
  journal_date_jst: journalDateSchema,
  declaration_status: z.enum(visibleDeclarationStatuses),
  version: z.number().int(),
  cheer_count: z.number().int(),
  doubt_count: z.number().int(),
  free_count: z.number().int(),
  trust_count: z.number().int(),
  caller_reaction: z.enum(journalReactionKinds).nullable(),
});

const journalMutationShape = {
  body: z.string().min(1).max(500),
  callerReaction: z.enum(journalReactionKinds).nullable(),
  cheerCount: z.number().int(),
  code: z.string().min(1),
  createdAt: z.string().min(1),
  declarationId: uuidSchema,
  declarationStatus: z.enum(visibleDeclarationStatuses),
  doubtCount: z.number().int(),
  freeCount: z.number().int(),
  journalDate: journalDateSchema,
  journalId: uuidSchema,
  ok: z.literal(true),
  ownerHandle: z.string().min(1),
  trustCount: z.number().int(),
  version: z.number().int(),
} as const;

export const postJournalResponseSchema = z.discriminatedUnion("ok", [
  z.object({ ...journalMutationShape, code: z.literal("journal_posted") }),
  z.object({
    ok: z.literal(false),
    code: z.enum([
      "declaration_not_found",
      "forbidden_owner",
      "idempotency_conflict",
      "invalid_body",
      "invalid_request",
      "invalid_state",
      "journal_already_exists_for_day",
      "unauthenticated",
    ]),
    journalId: uuidSchema.nullable(),
    declarationId: uuidSchema.nullable(),
    declarationStatus: z.string().nullable(),
  }),
]);

export const reactToJournalResponseSchema = z.discriminatedUnion("ok", [
  z.object({
    ...journalMutationShape,
    code: z.enum(["reaction_removed", "reaction_replaced", "reaction_set"]),
  }),
  z.object({
    ok: z.literal(false),
    code: z.enum([
      "idempotency_conflict",
      "invalid_reaction",
      "invalid_request",
      "journal_not_found",
      "unauthenticated",
    ]),
    journalId: uuidSchema.nullable(),
  }),
]);

export type DeclarationJournal = z.infer<typeof declarationJournalSchema>;
export type JournalReactionKind = (typeof journalReactionKinds)[number];
export type PostJournalResponse = z.infer<typeof postJournalResponseSchema>;
export type ReactToJournalResponse = z.infer<typeof reactToJournalResponseSchema>;
