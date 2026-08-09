import { describe, expect, it } from "vitest";

import { buildEvidenceObjectPath, createEvidenceAdapter } from "./index.ts";

describe("createEvidenceAdapter", () => {
  it("builds the deterministic owner/declaration/request storage path", () => {
    expect(
      buildEvidenceObjectPath({
        declarationId: "96444444-0000-0000-0000-000000000010",
        ownerId: "96444444-0000-0000-0000-000000000011",
        requestId: "96444444-0000-0000-0000-000000000012",
      }),
    ).toBe(
      "96444444-0000-0000-0000-000000000011/96444444-0000-0000-0000-000000000010/96444444-0000-0000-0000-000000000012",
    );
  });

  it("maps malformed submit_evidence payloads to a typed parser error", async () => {
    const adapter = createEvidenceAdapter({
      functions: {
        async judge() {
          throw new Error("judge is not part of this test");
        },
      },
      mutations: {
        async submit() {
          return {
            data: {
              ok: true,
              code: "evidence_submitted",
            },
            error: null,
          };
        },
      },
      storage: {
        async createSignedUrl() {
          throw new Error("signed url is not part of this test");
        },
        async upload() {
          throw new Error("upload is not part of this test");
        },
      },
    });

    const result = await adapter.submitEvidence({
      declarationId: "96444444-0000-0000-0000-000000000010",
      objectPath:
        "96444444-0000-0000-0000-000000000011/96444444-0000-0000-0000-000000000010/96444444-0000-0000-0000-000000000012",
      requestId: "96444444-0000-0000-0000-000000000013",
    });

    expect(result).toEqual({
      ok: false,
      error: {
        functionName: "submit_evidence",
        kind: "payload_invalid",
      },
    });
  });

  it("surfaces stable submit and judge codes with function context", async () => {
    const adapter = createEvidenceAdapter({
      functions: {
        async judge() {
          return {
            data: {
              ok: false,
              code: "forbidden_owner",
              declarationId: "96444444-0000-0000-0000-000000000020",
              outcome: null,
              winningSide: null,
              transactionId: null,
              topDoBettorId: null,
              topNoBettorId: null,
              settledAt: null,
            },
            error: null,
          };
        },
      },
      mutations: {
        async submit() {
          return {
            data: {
              ok: false,
              code: "object_not_found",
              declarationId: "96444444-0000-0000-0000-000000000020",
              status: "open",
              objectPath: null,
              mimeType: null,
              sizeBytes: null,
              submittedAt: null,
            },
            error: null,
          };
        },
      },
      storage: {
        async createSignedUrl() {
          return {
            data: {
              signedUrl: "http://127.0.0.1/object?token=abc",
            },
            error: null,
          };
        },
        async upload() {
          return {
            data: { path: "ignored" },
            error: null,
          };
        },
      },
    });

    const submitResult = await adapter.submitEvidence({
      declarationId: "96444444-0000-0000-0000-000000000020",
      objectPath: "owner/declaration/request",
      requestId: "96444444-0000-0000-0000-000000000021",
    });
    const judgeResult = await adapter.judgeDeclaration({
      declarationId: "96444444-0000-0000-0000-000000000020",
      requestId: "96444444-0000-0000-0000-000000000022",
    });
    const signedUrlResult = await adapter.createSignedEvidenceUrl({
      objectPath: "owner/declaration/request",
    });

    expect(submitResult).toEqual({
      ok: false,
      error: {
        functionName: "submit_evidence",
        kind: "stable_code",
        stableCode: "object_not_found",
      },
    });
    expect(judgeResult).toEqual({
      ok: false,
      error: {
        functionName: "judge_declaration",
        kind: "stable_code",
        stableCode: "forbidden_owner",
      },
    });
    expect(signedUrlResult.ok).toBe(true);
    if (!signedUrlResult.ok) {
      throw new Error("signed url result unexpectedly failed");
    }
    expect(signedUrlResult.value.expiresInSeconds).toBe(300);
    expect(signedUrlResult.value.signedUrl).toContain("token=abc");
  });
});
