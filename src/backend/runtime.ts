import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import {
  type AuthConfiguration,
  type AuthConfigurationError,
  type AuthResult,
  createAuthAdapter,
  createSupabaseAuthTransport,
  type EnvironmentSource,
  readAuthConfiguration,
} from "./auth/index.ts";
import { createBettingAdapter, createSupabaseBettingTransport } from "./betting/index.ts";
import type { Database } from "./database.types.ts";
import {
  createDeclarationsAdapter,
  createSupabaseDeclarationsTransport,
} from "./declarations/index.ts";
import { createEvidenceAdapter, createSupabaseEvidenceTransport } from "./evidence/index.ts";
import {
  createJournalsAdapter,
  createJournalsRealtimeAdapter,
  createSupabaseJournalsRealtimeTransport,
  createSupabaseJournalsTransport,
} from "./journals/index.ts";
import { createRankingsAdapter, createSupabaseRankingsTransport } from "./rankings/index.ts";

/**
 * ブラウザ側で使う唯一の Supabase client。
 *
 * 各ドメインの `createSupabase*Client` は smoke script 用に
 * `persistSession: false` で固定されているので、frontend では使わない。
 * frontend は 1 セッションを全ドメインで共有する必要があるため、
 * ここで作った client を全 transport に配る。
 */
export const createBrowserSupabaseClient = (
  configuration: AuthConfiguration,
): SupabaseClient<Database> =>
  createClient<Database>(configuration.supabaseUrl, configuration.publishableKey, {
    auth: {
      autoRefreshToken: true,
      detectSessionInUrl: false,
      persistSession: true,
      storageKey: "canble.auth",
    },
  });

export type CanbleRuntime = {
  readonly auth: ReturnType<typeof createAuthAdapter>;
  readonly betting: ReturnType<typeof createBettingAdapter>;
  readonly client: SupabaseClient<Database>;
  readonly configuration: AuthConfiguration;
  readonly declarations: ReturnType<typeof createDeclarationsAdapter>;
  readonly evidence: ReturnType<typeof createEvidenceAdapter>;
  readonly journals: ReturnType<typeof createJournalsAdapter>;
  readonly journalsRealtime: ReturnType<typeof createJournalsRealtimeAdapter>;
  readonly rankings: ReturnType<typeof createRankingsAdapter>;
};

export const createCanbleRuntime = (configuration: AuthConfiguration): CanbleRuntime => {
  const client = createBrowserSupabaseClient(configuration);

  return {
    auth: createAuthAdapter(createSupabaseAuthTransport(client)),
    betting: createBettingAdapter(createSupabaseBettingTransport(client)),
    client,
    configuration,
    declarations: createDeclarationsAdapter(createSupabaseDeclarationsTransport(client)),
    evidence: createEvidenceAdapter(createSupabaseEvidenceTransport(client)),
    journals: createJournalsAdapter(createSupabaseJournalsTransport(client)),
    journalsRealtime: createJournalsRealtimeAdapter(
      createSupabaseJournalsRealtimeTransport(client),
    ),
    rankings: createRankingsAdapter(createSupabaseRankingsTransport(client)),
  };
};

/**
 * `import.meta.env` から必要な 2 キーだけを取り出す。
 * `import.meta.env` は boolean も含むので、そのまま渡さず絞る。
 */
export const readBrowserEnvironment = (env: ImportMetaEnv): EnvironmentSource => ({
  VITE_SUPABASE_PUBLISHABLE_KEY: env.VITE_SUPABASE_PUBLISHABLE_KEY,
  VITE_SUPABASE_URL: env.VITE_SUPABASE_URL,
});

export const readBrowserAuthConfiguration = (
  env: ImportMetaEnv,
): AuthResult<AuthConfiguration, AuthConfigurationError> =>
  readAuthConfiguration(readBrowserEnvironment(env));
