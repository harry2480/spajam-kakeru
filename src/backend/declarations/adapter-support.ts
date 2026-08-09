import type { PublishDeclarationResponse, ReviewDeclarationResponse } from "./contracts.ts";

export type DeclarationsFunctionName =
  | "get_declaration_card"
  | "list_floor_declaration_cards"
  | "publish_declaration"
  | "review_declaration";

type PublishStableCode = Extract<PublishDeclarationResponse, { readonly ok: false }>["code"];
type ReviewStableCode = Extract<ReviewDeclarationResponse, { readonly ok: false }>["code"];

export type DeclarationsAdapterError =
  | {
      readonly details: string;
      readonly functionName: DeclarationsFunctionName;
      readonly kind: "transport_failed";
    }
  | {
      readonly functionName: DeclarationsFunctionName;
      readonly kind: "payload_invalid";
    }
  | {
      readonly declarationId: string;
      readonly functionName: "get_declaration_card";
      readonly kind: "stable_code";
      readonly stableCode: "not_found";
    }
  | {
      readonly functionName: "publish_declaration";
      readonly kind: "stable_code";
      readonly stableCode: PublishStableCode;
    }
  | {
      readonly functionName: "review_declaration";
      readonly kind: "stable_code";
      readonly stableCode: ReviewStableCode;
    };

export type DeclarationsResult<T> =
  | {
      readonly ok: true;
      readonly value: T;
    }
  | {
      readonly error: DeclarationsAdapterError;
      readonly ok: false;
    };

export const parsePayload = <T>(
  functionName: DeclarationsFunctionName,
  raw: unknown,
  parser: {
    readonly safeParse: (value: unknown) => { success: true; data: T } | { success: false };
  },
): DeclarationsResult<T> => {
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

export const publishStableCodeError = (
  stableCode: PublishStableCode,
): {
  readonly error: DeclarationsAdapterError;
  readonly ok: false;
} => ({
  ok: false,
  error: {
    functionName: "publish_declaration",
    kind: "stable_code",
    stableCode,
  },
});

export const reviewStableCodeError = (
  stableCode: ReviewStableCode,
): {
  readonly error: DeclarationsAdapterError;
  readonly ok: false;
} => ({
  ok: false,
  error: {
    functionName: "review_declaration",
    kind: "stable_code",
    stableCode,
  },
});

export const toMissingCard = (
  declarationId: string,
): {
  readonly error: DeclarationsAdapterError;
  readonly ok: false;
} => ({
  ok: false,
  error: {
    declarationId,
    functionName: "get_declaration_card",
    kind: "stable_code",
    stableCode: "not_found",
  },
});

export const transportFailure = (
  functionName: DeclarationsFunctionName,
  details: string,
): {
  readonly error: DeclarationsAdapterError;
  readonly ok: false;
} => ({
  ok: false,
  error: {
    details,
    functionName,
    kind: "transport_failed",
  },
});
