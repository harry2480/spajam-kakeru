import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { AuthConfiguration } from "../auth/contracts.ts";
import type { Database } from "../database.types.ts";

export type JournalsTransportError = {
  readonly code: string | null;
  readonly message: string;
  readonly name: string | null;
  readonly status: number | null;
};

export type JournalsTransportResult = {
  readonly data: unknown;
  readonly error: JournalsTransportError | null;
};

export type JournalsTransport = {
  readonly journals: {
    readonly listByDeclaration: (args: {
      readonly declarationId: string;
    }) => Promise<JournalsTransportResult>;
    readonly listByDeclarations: (args: {
      readonly declarationIds: readonly string[];
    }) => Promise<JournalsTransportResult>;
  };
  readonly mutations: {
    readonly post: (args: {
      readonly body: string;
      readonly declarationId: string;
      readonly requestId: string;
    }) => Promise<JournalsTransportResult>;
    readonly react: (args: {
      readonly journalId: string;
      readonly reaction: string;
      readonly requestId: string;
    }) => Promise<JournalsTransportResult>;
  };
};

const readString = (value: unknown): string | null => (typeof value === "string" ? value : null);
const readNumber = (value: unknown): number | null => (typeof value === "number" ? value : null);

type ErrorMetadata = {
  readonly code?: unknown;
  readonly name?: unknown;
  readonly status?: unknown;
};

const isErrorMetadata = (value: unknown): value is ErrorMetadata =>
  typeof value === "object" && value !== null;

const toTransportError = (
  error: { readonly message: string } | null,
): JournalsTransportError | null => {
  if (error === null) return null;
  const metadata: ErrorMetadata = isErrorMetadata(error) ? error : {};
  return {
    code: readString(metadata.code),
    message: error.message,
    name: readString(metadata.name),
    status: readNumber(metadata.status),
  };
};

export const createSupabaseJournalsClient = (
  configuration: AuthConfiguration,
): SupabaseClient<Database> =>
  createClient<Database>(configuration.supabaseUrl, configuration.publishableKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

export const declarationJournalColumns =
  "id, declaration_id, owner_handle, body, created_at, journal_date_jst, declaration_status, version, cheer_count, doubt_count, free_count, trust_count, caller_reaction";

export const createSupabaseJournalsTransport = (
  client: SupabaseClient<Database>,
): JournalsTransport => ({
  journals: {
    async listByDeclaration(args) {
      const { data, error } = await client
        .from("declaration_journals")
        .select(declarationJournalColumns)
        .eq("declaration_id", args.declarationId)
        .order("created_at", { ascending: false });
      return { data, error: toTransportError(error) };
    },
    async listByDeclarations(args) {
      if (args.declarationIds.length === 0) {
        return { data: [], error: null };
      }

      const { data, error } = await client
        .from("declaration_journals")
        .select(declarationJournalColumns)
        .in("declaration_id", args.declarationIds)
        .order("created_at", { ascending: false });
      return { data, error: toTransportError(error) };
    },
  },
  mutations: {
    async post(args) {
      const { data, error } = await client.rpc("post_journal", {
        p_body: args.body,
        p_declaration_id: args.declarationId,
        p_request_id: args.requestId,
      });
      return { data, error: toTransportError(error) };
    },
    async react(args) {
      const { data, error } = await client.rpc("react_to_journal", {
        p_journal_id: args.journalId,
        p_reaction: args.reaction,
        p_request_id: args.requestId,
      });
      return { data, error: toTransportError(error) };
    },
  },
});
