import type { JudgeDeclarationResponse, SubmitEvidenceResponse } from "./contracts.ts";

export type EvidenceFunctionName =
  | "create_signed_evidence_url"
  | "judge_declaration"
  | "submit_evidence"
  | "upload_evidence_object";

type JudgeStableCode = Extract<JudgeDeclarationResponse, { readonly ok: false }>["code"];
type SubmitStableCode = Extract<SubmitEvidenceResponse, { readonly ok: false }>["code"];

export type EvidenceAdapterError =
  | {
      readonly details: string;
      readonly functionName: EvidenceFunctionName;
      readonly kind: "transport_failed";
    }
  | {
      readonly functionName: EvidenceFunctionName;
      readonly kind: "payload_invalid";
    }
  | {
      readonly functionName: "judge_declaration";
      readonly kind: "stable_code";
      readonly stableCode: JudgeStableCode;
    }
  | {
      readonly functionName: "submit_evidence";
      readonly kind: "stable_code";
      readonly stableCode: SubmitStableCode;
    };

export type EvidenceResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: EvidenceAdapterError };

export const parsePayload = <T>(
  functionName: EvidenceFunctionName,
  raw: unknown,
  parser: {
    readonly safeParse: (value: unknown) => { success: true; data: T } | { success: false };
  },
): EvidenceResult<T> => {
  const parsedPayload = parser.safeParse(raw);

  if (!parsedPayload.success) {
    return {
      ok: false,
      error: {
        functionName,
        kind: "payload_invalid",
      },
    };
  }

  return {
    ok: true,
    value: parsedPayload.data,
  };
};

export const judgeStableCodeError = (stableCode: JudgeStableCode) => ({
  ok: false as const,
  error: {
    functionName: "judge_declaration" as const,
    kind: "stable_code" as const,
    stableCode,
  },
});

export const submitStableCodeError = (stableCode: SubmitStableCode) => ({
  ok: false as const,
  error: {
    functionName: "submit_evidence" as const,
    kind: "stable_code" as const,
    stableCode,
  },
});

export const transportFailure = (functionName: EvidenceFunctionName, details: string) => ({
  ok: false as const,
  error: {
    details,
    functionName,
    kind: "transport_failed" as const,
  },
});
