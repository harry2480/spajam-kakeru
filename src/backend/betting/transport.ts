import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { AuthConfiguration } from "../auth/contracts.ts";
import type { Database } from "../database.types.ts";

export type BettingTransportError = {
  readonly code: string | null;
  readonly message: string;
  readonly name: string | null;
  readonly status: number | null;
};

export type BettingTransportResult = {
  readonly data: unknown;
  readonly error: BettingTransportError | null;
};

export type BettingTransport = {
  readonly bets: {
    readonly listAllMine: () => Promise<BettingTransportResult>;
    readonly listMine: (args: {
      readonly declarationId: string;
    }) => Promise<BettingTransportResult>;
  };
  readonly mutations: {
    readonly place: (args: {
      readonly amount: number;
      readonly declarationId: string;
      readonly requestId: string;
      readonly side: string;
    }) => Promise<BettingTransportResult>;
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
): BettingTransportError | null => {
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

export const createSupabaseBettingClient = (
  configuration: AuthConfiguration,
): SupabaseClient<Database> =>
  createClient<Database>(configuration.supabaseUrl, configuration.publishableKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

const myBetColumns = "declaration_id, side, amount, created_at";

export const createSupabaseBettingTransport = (
  client: SupabaseClient<Database>,
): BettingTransport => ({
  bets: {
    async listAllMine() {
      // my_bets は auth.uid() で絞り込み済みなので、条件なしで自分の賭けだけが返る
      const { data, error } = await client
        .from("my_bets")
        .select(myBetColumns)
        .order("created_at", { ascending: false });

      return {
        data,
        error: toTransportError(error),
      };
    },
    async listMine(args) {
      const { data, error } = await client
        .from("my_bets")
        .select(myBetColumns)
        .eq("declaration_id", args.declarationId)
        .maybeSingle();

      return {
        data,
        error: toTransportError(error),
      };
    },
  },
  mutations: {
    async place(args) {
      const { data, error } = await client.rpc("place_bet", {
        p_amount: args.amount,
        p_declaration_id: args.declarationId,
        p_request_id: args.requestId,
        p_side: args.side,
      });

      return {
        data,
        error: toTransportError(error),
      };
    },
  },
});
