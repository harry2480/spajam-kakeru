import { z } from "zod";

const uuidSchema = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);

export const declarationDeadlineKinds = [
  "in_3_days",
  "this_sunday_2359_jst",
  "end_of_month_jst",
] as const;

export const declarationStatuses = [
  "draft_review",
  "rejected",
  "approved",
  "open",
  "evidence_submitted",
  "settled",
] as const;

const reviewShapeSchema = z.object({
  decision: z.enum(["approved", "rejected"]),
  reasonCode: z.enum(["verifiable", "unverifiable"]),
  summary: z.string().min(1),
});

export const reviewDeclarationResponseSchema = z.discriminatedUnion("ok", [
  z.object({
    ok: z.literal(true),
    code: z.enum(["approved", "unverifiable"]),
    declarationId: uuidSchema,
    actorId: uuidSchema,
    body: z.string().min(1),
    deadlineKind: z.enum(declarationDeadlineKinds),
    dueAt: z.string().min(1),
    status: z.enum(["approved", "rejected"]),
    review: reviewShapeSchema,
  }),
  z.object({
    ok: z.literal(false),
    code: z.enum([
      "duplicate_active_declaration",
      "idempotency_conflict",
      "internal_error",
      "invalid_deadline_kind",
      "invalid_request",
      "unauthenticated",
    ]),
    declarationId: uuidSchema.nullable(),
    actorId: uuidSchema.nullable(),
    body: z.string().nullable(),
    deadlineKind: z.string(),
    dueAt: z.string().nullable(),
    status: z.null(),
    review: z.null(),
  }),
]);

export const publishDeclarationResponseSchema = z.discriminatedUnion("ok", [
  z.object({
    ok: z.literal(true),
    code: z.literal("published"),
    declarationId: uuidSchema,
    status: z.literal("open"),
    doPoints: z.number().int(),
    noPoints: z.number().int(),
    seedAmount: z.number().int(),
    dueAt: z.string().min(1),
  }),
  z.object({
    ok: z.literal(false),
    code: z.enum([
      "deadline_expired",
      "declaration_not_found",
      "forbidden_owner",
      "idempotency_conflict",
      "invalid_request",
      "invalid_state",
      "treasury_exhausted",
      "unauthenticated",
    ]),
    declarationId: uuidSchema.nullable(),
    status: z.enum(declarationStatuses).nullable(),
    doPoints: z.number().int().nullable(),
    noPoints: z.number().int().nullable(),
  }),
]);

export const declarationCardSchema = z.object({
  id: uuidSchema,
  owner_handle: z.string().min(1),
  body: z.string().min(1),
  deadline_kind: z.enum(declarationDeadlineKinds),
  due_at: z.string().min(1),
  proof_requirement: z.string().min(1),
  status: z.enum(["open", "evidence_submitted", "settled"]),
  do_points: z.number().int(),
  no_points: z.number().int(),
  do_count: z.number().int(),
  no_count: z.number().int(),
  version: z.number().int(),
  created_at: z.string().min(1),
  reviewed_at: z.string().min(1).nullable(),
  published_at: z.string().min(1).nullable(),
});

export type DeclarationDeadlineKind = (typeof declarationDeadlineKinds)[number];
export type DeclarationCard = z.infer<typeof declarationCardSchema>;
export type PublishDeclarationResponse = z.infer<typeof publishDeclarationResponseSchema>;
export type ReviewDeclarationResponse = z.infer<typeof reviewDeclarationResponseSchema>;
