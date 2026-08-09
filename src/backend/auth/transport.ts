import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "../database.types.ts";
import type { AuthConfiguration } from "./contracts.ts";

export type RpcFunctionName = "bootstrap_points" | "get_my_profile" | "update_my_profile_handle";

export type AuthTransportError = {
  readonly code: string | null;
  readonly message: string;
  readonly name: string | null;
  readonly status: number | null;
};

export type AuthTransportSession = {
  readonly access_token: string;
  readonly refresh_token: string;
  readonly user: {
    readonly id: string;
  };
};

export type AuthTransportSessionResult = {
  readonly data: {
    readonly session: AuthTransportSession | null;
  };
  readonly error: AuthTransportError | null;
};

export type AuthTransportRpcResult = {
  readonly data: unknown;
  readonly error: AuthTransportError | null;
};

export type AuthTransport = {
  readonly auth: {
    readonly getSession: () => Promise<AuthTransportSessionResult>;
    readonly setSession: (session: {
      readonly access_token: string;
      readonly refresh_token: string;
    }) => Promise<AuthTransportSessionResult>;
    readonly signInAnonymously: () => Promise<AuthTransportSessionResult>;
  };
  readonly rpc: {
    readonly bootstrapPoints: (args: {
      readonly p_request_id: string;
    }) => Promise<AuthTransportRpcResult>;
    readonly getMyProfile: () => Promise<AuthTransportRpcResult>;
    readonly updateMyProfileHandle: (args: {
      readonly p_handle: string;
    }) => Promise<AuthTransportRpcResult>;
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
): AuthTransportError | null => {
  if (error === null) {
    return null;
  }

  const record: ErrorMetadata = isErrorMetadata(error) ? error : {};

  return {
    code: readString(record.code),
    message: error.message,
    name: readString(record.name),
    status: readNumber(record.status),
  };
};

export const createSupabaseAuthClient = (
  configuration: AuthConfiguration,
): SupabaseClient<Database> =>
  createClient<Database>(configuration.supabaseUrl, configuration.publishableKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

const mapSupabaseSession = (
  session: {
    readonly access_token: string;
    readonly refresh_token: string;
    readonly user: {
      readonly id: string;
    };
  } | null,
): AuthTransportSession | null => {
  if (session === null) {
    return null;
  }

  return {
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    user: {
      id: session.user.id,
    },
  };
};

export const createSupabaseAuthTransport = (client: SupabaseClient<Database>): AuthTransport => ({
  auth: {
    async getSession() {
      const { data, error } = await client.auth.getSession();

      return {
        data: {
          session: mapSupabaseSession(data.session),
        },
        error: toTransportError(error),
      };
    },
    async setSession(session) {
      const { data, error } = await client.auth.setSession(session);

      return {
        data: {
          session: mapSupabaseSession(data.session),
        },
        error: toTransportError(error),
      };
    },
    async signInAnonymously() {
      const { data, error } = await client.auth.signInAnonymously();

      return {
        data: {
          session: mapSupabaseSession(data.session),
        },
        error: toTransportError(error),
      };
    },
  },
  rpc: {
    async bootstrapPoints(args) {
      const { data, error } = await client.rpc("bootstrap_points", args);

      return {
        data,
        error: toTransportError(error),
      };
    },
    async getMyProfile() {
      const { data, error } = await client.rpc("get_my_profile");

      return {
        data,
        error: toTransportError(error),
      };
    },
    async updateMyProfileHandle(args) {
      const { data, error } = await client.rpc("update_my_profile_handle", args);

      return {
        data,
        error: toTransportError(error),
      };
    },
  },
});
