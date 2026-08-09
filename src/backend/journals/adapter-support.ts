import type { PostJournalResponse, ReactToJournalResponse } from "./contracts.ts";

export type JournalsFunctionName =
  | "list_declaration_journals"
  | "list_journals_by_declarations"
  | "post_journal"
  | "react_to_journal";

type PostJournalStableCode = Extract<PostJournalResponse, { readonly ok: false }>["code"];
type ReactToJournalStableCode = Extract<ReactToJournalResponse, { readonly ok: false }>["code"];

export type JournalsAdapterError =
  | {
      readonly details: string;
      readonly functionName: JournalsFunctionName;
      readonly kind: "transport_failed";
    }
  | {
      readonly functionName: JournalsFunctionName;
      readonly kind: "payload_invalid";
    }
  | {
      readonly functionName: "post_journal";
      readonly kind: "stable_code";
      readonly stableCode: PostJournalStableCode;
    }
  | {
      readonly functionName: "react_to_journal";
      readonly kind: "stable_code";
      readonly stableCode: ReactToJournalStableCode;
    };

export type JournalsResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: JournalsAdapterError };

export const parsePayload = <T>(
  functionName: JournalsFunctionName,
  raw: unknown,
  parser: {
    readonly safeParse: (value: unknown) => { success: true; data: T } | { success: false };
  },
): JournalsResult<T> => {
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

export const postJournalStableCodeError = (stableCode: PostJournalStableCode) => ({
  ok: false as const,
  error: {
    functionName: "post_journal" as const,
    kind: "stable_code" as const,
    stableCode,
  },
});

export const reactToJournalStableCodeError = (stableCode: ReactToJournalStableCode) => ({
  ok: false as const,
  error: {
    functionName: "react_to_journal" as const,
    kind: "stable_code" as const,
    stableCode,
  },
});

export const transportFailure = (functionName: JournalsFunctionName, details: string) => ({
  ok: false as const,
  error: {
    details,
    functionName,
    kind: "transport_failed" as const,
  },
});
