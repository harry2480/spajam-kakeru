import {
  type JournalsAdapterError,
  type JournalsResult,
  parsePayload,
  postJournalStableCodeError,
  reactToJournalStableCodeError,
  transportFailure,
} from "./adapter-support.ts";
import {
  type DeclarationJournal,
  declarationJournalSchema,
  postJournalResponseSchema,
  reactToJournalResponseSchema,
} from "./contracts.ts";
import type { JournalsTransport } from "./transport.ts";

const declarationJournalListSchema = declarationJournalSchema.array();

export const createJournalsAdapter = (transport: JournalsTransport) => ({
  async listDeclarationJournals(input: {
    readonly declarationId: string;
  }): Promise<JournalsResult<readonly DeclarationJournal[]>> {
    const listResult = await transport.journals.listByDeclaration(input);

    if (listResult.error !== null) {
      return transportFailure("list_declaration_journals", listResult.error.message);
    }

    return parsePayload("list_declaration_journals", listResult.data, declarationJournalListSchema);
  },

  async listJournalsByDeclarations(input: {
    readonly declarationIds: readonly string[];
  }): Promise<JournalsResult<readonly DeclarationJournal[]>> {
    const listResult = await transport.journals.listByDeclarations(input);

    if (listResult.error !== null) {
      return transportFailure("list_journals_by_declarations", listResult.error.message);
    }

    return parsePayload(
      "list_journals_by_declarations",
      listResult.data ?? [],
      declarationJournalListSchema,
    );
  },

  async postJournal(input: {
    readonly body: string;
    readonly declarationId: string;
    readonly requestId: string;
  }) {
    const postResult = await transport.mutations.post(input);

    if (postResult.error !== null) {
      return transportFailure("post_journal", postResult.error.message);
    }

    const parsedPayload = parsePayload("post_journal", postResult.data, postJournalResponseSchema);
    if (!parsedPayload.ok) return parsedPayload;
    if (!parsedPayload.value.ok) return postJournalStableCodeError(parsedPayload.value.code);
    return { ok: true as const, value: parsedPayload.value };
  },

  async reactToJournal(input: {
    readonly journalId: string;
    readonly reaction: string;
    readonly requestId: string;
  }) {
    const reactResult = await transport.mutations.react(input);

    if (reactResult.error !== null) {
      return transportFailure("react_to_journal", reactResult.error.message);
    }

    const parsedPayload = parsePayload(
      "react_to_journal",
      reactResult.data,
      reactToJournalResponseSchema,
    );
    if (!parsedPayload.ok) return parsedPayload;
    if (!parsedPayload.value.ok) return reactToJournalStableCodeError(parsedPayload.value.code);
    return { ok: true as const, value: parsedPayload.value };
  },
});

export type { JournalsAdapterError };
