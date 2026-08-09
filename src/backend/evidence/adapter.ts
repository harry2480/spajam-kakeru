import {
  type EvidenceAdapterError,
  type EvidenceResult,
  judgeStableCodeError,
  parsePayload,
  submitStableCodeError,
  transportFailure,
} from "./adapter-support.ts";
import {
  type EvidenceMimeType,
  evidenceBucketId,
  evidenceSignedUrlSchema,
  evidenceUploadObjectSchema,
  type JudgeDeclarationResponse,
  judgeDeclarationResponseSchema,
  type SubmitEvidenceResponse,
  submitEvidenceResponseSchema,
} from "./contracts.ts";
import type { EvidenceTransport } from "./transport.ts";

const buildExpiresAtIso = (expiresInSeconds: number): string =>
  new Date(Date.now() + expiresInSeconds * 1000).toISOString();

export const buildEvidenceObjectPath = (input: {
  readonly declarationId: string;
  readonly ownerId: string;
  readonly requestId: string;
}): string => `${input.ownerId}/${input.declarationId}/${input.requestId}`;

const unwrapJudgeResponse = (
  payload: JudgeDeclarationResponse,
): EvidenceResult<Extract<JudgeDeclarationResponse, { readonly ok: true }>> => {
  if (!payload.ok) {
    return judgeStableCodeError(payload.code);
  }

  return {
    ok: true,
    value: payload,
  };
};

const unwrapSubmitResponse = (
  payload: SubmitEvidenceResponse,
): EvidenceResult<Extract<SubmitEvidenceResponse, { readonly ok: true }>> => {
  if (!payload.ok) {
    return submitStableCodeError(payload.code);
  }

  return {
    ok: true,
    value: payload,
  };
};

export const createEvidenceAdapter = (transport: EvidenceTransport) => ({
  async createSignedEvidenceUrl(input: { readonly objectPath: string }) {
    const signedUrlResult = await transport.storage.createSignedUrl({
      expiresInSeconds: 300,
      objectPath: input.objectPath,
    });

    if (signedUrlResult.error !== null) {
      return transportFailure("create_signed_evidence_url", signedUrlResult.error.message);
    }

    const parsedResult = parsePayload(
      "create_signed_evidence_url",
      {
        expiresAt: buildExpiresAtIso(300),
        expiresInSeconds: 300,
        objectPath: input.objectPath,
        signedUrl:
          typeof signedUrlResult.data === "object" &&
          signedUrlResult.data !== null &&
          "signedUrl" in signedUrlResult.data &&
          typeof signedUrlResult.data.signedUrl === "string"
            ? signedUrlResult.data.signedUrl
            : null,
      },
      evidenceSignedUrlSchema,
    );

    return parsedResult;
  },

  async judgeDeclaration(input: {
    readonly declarationId: string;
    readonly requestId: string;
  }): Promise<EvidenceResult<Extract<JudgeDeclarationResponse, { readonly ok: true }>>> {
    const judgeResult = await transport.functions.judge(input);

    if (judgeResult.error !== null) {
      return transportFailure("judge_declaration", judgeResult.error.message);
    }

    const parsedPayload = parsePayload(
      "judge_declaration",
      judgeResult.data,
      judgeDeclarationResponseSchema,
    );

    if (!parsedPayload.ok) {
      return parsedPayload;
    }

    return unwrapJudgeResponse(parsedPayload.value);
  },

  async submitEvidence(input: {
    readonly declarationId: string;
    readonly objectPath: string;
    readonly requestId: string;
  }): Promise<EvidenceResult<Extract<SubmitEvidenceResponse, { readonly ok: true }>>> {
    const submitResult = await transport.mutations.submit(input);

    if (submitResult.error !== null) {
      return transportFailure("submit_evidence", submitResult.error.message);
    }

    const parsedPayload = parsePayload(
      "submit_evidence",
      submitResult.data,
      submitEvidenceResponseSchema,
    );

    if (!parsedPayload.ok) {
      return parsedPayload;
    }

    return unwrapSubmitResponse(parsedPayload.value);
  },

  async uploadEvidenceObject(input: {
    readonly body: ArrayBuffer | Blob | Uint8Array;
    readonly contentType: EvidenceMimeType;
    readonly declarationId: string;
    readonly ownerId: string;
    readonly requestId: string;
  }) {
    const objectPath = buildEvidenceObjectPath({
      declarationId: input.declarationId,
      ownerId: input.ownerId,
      requestId: input.requestId,
    });
    const uploadResult = await transport.storage.upload({
      body: input.body,
      contentType: input.contentType,
      objectPath,
    });

    if (uploadResult.error !== null) {
      return transportFailure("upload_evidence_object", uploadResult.error.message);
    }

    return parsePayload(
      "upload_evidence_object",
      {
        bucketId: evidenceBucketId,
        contentType: input.contentType,
        objectPath,
      },
      evidenceUploadObjectSchema,
    );
  },
});

export type { EvidenceAdapterError };
