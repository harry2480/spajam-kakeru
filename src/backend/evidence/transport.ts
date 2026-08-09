import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { AuthConfiguration } from "../auth/contracts.ts";
import type { Database } from "../database.types.ts";
import { type EvidenceMimeType, evidenceBucketId } from "./contracts.ts";

export type EvidenceTransportError = {
  readonly code: string | null;
  readonly message: string;
  readonly name: string | null;
  readonly status: number | null;
};

export type EvidenceTransportResult = {
  readonly data: unknown;
  readonly error: EvidenceTransportError | null;
};

export type EvidenceUploadBody = ArrayBuffer | Blob | Uint8Array;

export type EvidenceTransport = {
  readonly functions: {
    readonly judge: (args: {
      readonly declarationId: string;
      readonly requestId: string;
    }) => Promise<EvidenceTransportResult>;
  };
  readonly mutations: {
    readonly submit: (args: {
      readonly declarationId: string;
      readonly objectPath: string;
      readonly requestId: string;
    }) => Promise<EvidenceTransportResult>;
  };
  readonly storage: {
    readonly createSignedUrl: (args: {
      readonly expiresInSeconds: number;
      readonly objectPath: string;
    }) => Promise<EvidenceTransportResult>;
    readonly upload: (args: {
      readonly body: EvidenceUploadBody;
      readonly contentType: EvidenceMimeType;
      readonly objectPath: string;
    }) => Promise<EvidenceTransportResult>;
  };
};

const readNumber = (value: unknown): number | null => (typeof value === "number" ? value : null);
const readString = (value: unknown): string | null => (typeof value === "string" ? value : null);

type ErrorMetadata = {
  readonly code?: unknown;
  readonly name?: unknown;
  readonly status?: unknown;
  readonly statusCode?: unknown;
};

const isErrorMetadata = (value: unknown): value is ErrorMetadata =>
  typeof value === "object" && value !== null;

const toTransportError = (
  error: { readonly message: string } | null,
): EvidenceTransportError | null => {
  if (error === null) {
    return null;
  }

  const metadata: ErrorMetadata = isErrorMetadata(error) ? error : {};

  return {
    code: readString(metadata.code),
    message: error.message,
    name: readString(metadata.name),
    status: readNumber(metadata.status) ?? readNumber(metadata.statusCode),
  };
};

export const createSupabaseEvidenceClient = (
  configuration: AuthConfiguration,
): SupabaseClient<Database> =>
  createClient<Database>(configuration.supabaseUrl, configuration.publishableKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

export const createSupabaseEvidenceTransport = (
  client: SupabaseClient<Database>,
): EvidenceTransport => ({
  functions: {
    async judge(args) {
      const { data, error } = await client.functions.invoke("judge-declaration", {
        body: {
          declarationId: args.declarationId,
          requestId: args.requestId,
        },
      });

      return { data, error: toTransportError(error) };
    },
  },
  mutations: {
    async submit(args) {
      const { data, error } = await client.rpc("submit_evidence", {
        p_declaration_id: args.declarationId,
        p_object_path: args.objectPath,
        p_request_id: args.requestId,
      });

      return { data, error: toTransportError(error) };
    },
  },
  storage: {
    async createSignedUrl(args) {
      const { data, error } = await client.storage
        .from(evidenceBucketId)
        .createSignedUrl(args.objectPath, args.expiresInSeconds);

      return {
        data,
        error: toTransportError(error),
      };
    },
    async upload(args) {
      const { data, error } = await client.storage
        .from(evidenceBucketId)
        .upload(args.objectPath, args.body, {
          contentType: args.contentType,
          upsert: false,
        });

      return {
        data,
        error: toTransportError(error),
      };
    },
  },
});
