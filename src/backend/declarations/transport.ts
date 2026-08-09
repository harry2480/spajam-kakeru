import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { AuthConfiguration } from "../auth/contracts.ts";
import type { Database } from "../database.types.ts";

export type DeclarationsTransportError = {
  readonly code: string | null;
  readonly message: string;
  readonly name: string | null;
  readonly status: number | null;
};

export type DeclarationsTransportResult = {
  readonly data: unknown;
  readonly error: DeclarationsTransportError | null;
};

export type DeclarationCardQueryResult = {
  readonly data: unknown;
  readonly error: DeclarationsTransportError | null;
};

export type DeclarationsTransport = {
  readonly cards: {
    readonly getById: (args: {
      readonly declarationId: string;
    }) => Promise<DeclarationCardQueryResult>;
    readonly listFloor: (args: { readonly limit: number }) => Promise<DeclarationCardQueryResult>;
  };
  readonly mutations: {
    readonly publish: (args: {
      readonly declarationId: string;
      readonly requestId: string;
    }) => Promise<DeclarationsTransportResult>;
    readonly review: (args: {
      readonly body: string;
      readonly deadlineKind: string;
      readonly requestId: string;
    }) => Promise<DeclarationsTransportResult>;
  };
};

const readNumber = (value: unknown): number | null => (typeof value === "number" ? value : null);

const readString = (value: unknown): string | null => (typeof value === "string" ? value : null);

type ErrorMetadata = {
  readonly code?: unknown;
  readonly name?: unknown;
  readonly status?: unknown;
};

const isErrorMetadata = (value: unknown): value is ErrorMetadata =>
  typeof value === "object" && value !== null;

const toTransportError = (
  error: { readonly message: string } | null,
): DeclarationsTransportError | null => {
  if (error === null) {
    return null;
  }

  const metadata: ErrorMetadata = isErrorMetadata(error) ? error : {};

  return {
    code: readString(metadata.code),
    message: error.message,
    name: readString(metadata.name),
    status: readNumber(metadata.status),
  };
};

export const createSupabaseDeclarationsClient = (
  configuration: AuthConfiguration,
): SupabaseClient<Database> =>
  createClient<Database>(configuration.supabaseUrl, configuration.publishableKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

const declarationCardColumns =
  "id, owner_handle, body, deadline_kind, due_at, proof_requirement, status, do_points, no_points, do_count, no_count, version, created_at, reviewed_at, published_at";

export const createSupabaseDeclarationsTransport = (
  client: SupabaseClient<Database>,
): DeclarationsTransport => ({
  cards: {
    async getById(args) {
      const { data, error } = await client
        .from("declaration_cards")
        .select(declarationCardColumns)
        .eq("id", args.declarationId)
        .maybeSingle();

      return {
        data,
        error: toTransportError(error),
      };
    },
    async listFloor(args) {
      const { data, error } = await client
        .from("declaration_cards")
        .select(declarationCardColumns)
        .in("status", ["open", "evidence_submitted"])
        .order("due_at", { ascending: true })
        .limit(args.limit);

      return {
        data,
        error: toTransportError(error),
      };
    },
  },
  mutations: {
    async publish(args) {
      const { data, error } = await client.rpc("publish_declaration", {
        p_declaration_id: args.declarationId,
        p_request_id: args.requestId,
      });

      return {
        data,
        error: toTransportError(error),
      };
    },
    async review(args) {
      const { data, error } = await client.functions.invoke("review-declaration", {
        body: {
          body: args.body,
          deadlineKind: args.deadlineKind,
          requestId: args.requestId,
        },
      });

      return {
        data,
        error: toTransportError(error),
      };
    },
  },
});
