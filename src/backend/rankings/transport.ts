import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "../database.types.ts";

export type RankingsTransportError = {
  readonly code: string | null;
  readonly message: string;
  readonly name: string | null;
  readonly status: number | null;
};

export type RankingsTransportResult = {
  readonly data: unknown;
  readonly error: RankingsTransportError | null;
};

export type RankingsTransport = {
  readonly rankings: {
    readonly listBettors: (args: { readonly limit: number }) => Promise<RankingsTransportResult>;
    readonly listOwners: (args: { readonly limit: number }) => Promise<RankingsTransportResult>;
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
): RankingsTransportError | null => {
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

export const createSupabaseRankingsTransport = (
  client: SupabaseClient<Database>,
): RankingsTransport => ({
  rankings: {
    async listBettors(args) {
      const { data, error } = await client
        .from("bettor_rankings")
        .select("handle, settled_bets, hit_bets, hit_rate")
        .order("hit_rate", { ascending: false })
        .order("hit_bets", { ascending: false })
        .limit(args.limit);

      return { data, error: toTransportError(error) };
    },
    async listOwners(args) {
      const { data, error } = await client
        .from("owner_rankings")
        .select(
          "handle, settled_declarations, achieved_declarations, achievement_rate, current_streak",
        )
        .order("current_streak", { ascending: false })
        .order("achievement_rate", { ascending: false })
        .limit(args.limit);

      return { data, error: toTransportError(error) };
    },
  },
});
