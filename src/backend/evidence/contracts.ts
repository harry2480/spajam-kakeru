import { z } from "zod";

const uuidSchema = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);

export const evidenceBucketId = "evidence" as const;
export const evidenceMimeTypes = ["image/jpeg", "image/png", "image/webp"] as const;

export const submitEvidenceResponseSchema = z.discriminatedUnion("ok", [
  z.object({
    ok: z.literal(true),
    code: z.literal("evidence_submitted"),
    declarationId: uuidSchema,
    status: z.literal("evidence_submitted"),
    objectPath: z.string().min(1),
    mimeType: z.enum(evidenceMimeTypes),
    sizeBytes: z.number().int(),
    submittedAt: z.string().min(1),
  }),
  z.object({
    ok: z.literal(false),
    code: z.enum([
      "declaration_not_found",
      "evidence_window_closed",
      "forbidden_owner",
      "idempotency_conflict",
      "invalid_object_mime_type",
      "invalid_object_path",
      "invalid_object_size",
      "invalid_request",
      "invalid_state",
      "object_not_found",
      "object_not_owned",
      "unauthenticated",
    ]),
    declarationId: uuidSchema.nullable(),
    status: z.string().nullable(),
    objectPath: z.string().nullable(),
    mimeType: z.string().nullable(),
    sizeBytes: z.number().int().nullable(),
    submittedAt: z.string().nullable(),
  }),
]);

export const judgeDeclarationResponseSchema = z.discriminatedUnion("ok", [
  z.object({
    ok: z.literal(true),
    code: z.literal("settled"),
    declarationId: uuidSchema,
    outcome: z.enum(["achieved", "failed"]),
    winningSide: z.enum(["do", "no"]),
    transactionId: uuidSchema,
    topDoBettorId: uuidSchema.nullable(),
    topNoBettorId: uuidSchema.nullable(),
    settledAt: z.string().min(1),
  }),
  z.object({
    ok: z.literal(false),
    code: z.enum([
      "declaration_not_found",
      "forbidden_owner",
      "idempotency_conflict",
      "internal_error",
      "invalid_outcome",
      "invalid_request",
      "invalid_state",
      "unauthenticated",
    ]),
    declarationId: uuidSchema.nullable(),
    outcome: z.enum(["achieved", "failed"]).nullable(),
    winningSide: z.enum(["do", "no"]).nullable(),
    transactionId: uuidSchema.nullable(),
    topDoBettorId: uuidSchema.nullable(),
    topNoBettorId: uuidSchema.nullable(),
    settledAt: z.string().nullable(),
  }),
]);

export const evidenceUploadObjectSchema = z.object({
  bucketId: z.literal(evidenceBucketId),
  contentType: z.enum(evidenceMimeTypes),
  objectPath: z.string().min(1),
});

export const evidenceSignedUrlSchema = z.object({
  expiresAt: z.string().min(1),
  expiresInSeconds: z.literal(300),
  objectPath: z.string().min(1),
  signedUrl: z.string().min(1),
});

export type EvidenceMimeType = (typeof evidenceMimeTypes)[number];
export type EvidenceSignedUrl = z.infer<typeof evidenceSignedUrlSchema>;
export type EvidenceUploadObject = z.infer<typeof evidenceUploadObjectSchema>;
export type JudgeDeclarationResponse = z.infer<typeof judgeDeclarationResponseSchema>;
export type SubmitEvidenceResponse = z.infer<typeof submitEvidenceResponseSchema>;
