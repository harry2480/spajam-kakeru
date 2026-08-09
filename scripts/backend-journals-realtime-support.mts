import { randomUUID } from "node:crypto";

import { z } from "zod";

import type { createSupabaseAuthClient } from "../src/backend/auth/index.ts";
import type { DeclarationJournal } from "../src/backend/journals/index.ts";
import { runPsql } from "./backend-bootstrap-concurrency-support.mts";

const catalogReadinessSchema = z.object({
  journalsColumns: z.array(z.string()),
  reactionStatsPublished: z.boolean(),
});

export type SubscriptionState = {
  readonly snapshots: DeclarationJournal[][];
  readonly snapshotEvents: SnapshotEvent[];
  readonly statuses: string[];
};

export type SnapshotEvent = {
  readonly entries: readonly DeclarationJournal[];
  readonly observedAtMs: number;
};

export type ManagedSubscription = {
  readonly unsubscribe: () => Promise<unknown>;
};

export type LiveSubscription = ManagedSubscription & {
  readonly refetch: () => Promise<unknown>;
};

export type RawPayloadSink = {
  readonly journalEvents: RawJournalEvent[];
  readonly journalKeys: string[][];
  readonly statsKeys: string[][];
  readonly statuses: string[];
};

export type RawJournalEvent = {
  readonly journalId: string | null;
  readonly keys: readonly string[];
  readonly observedAtMs: number;
};

export const ensure = (condition: boolean, message: string): void => {
  if (!condition) throw new Error(message);
};

export const latest = (state: SubscriptionState): readonly DeclarationJournal[] =>
  state.snapshots.at(-1) ?? [];

export const makeSubscriptionState = (): SubscriptionState => ({
  snapshots: [],
  snapshotEvents: [],
  statuses: [],
});

export const waitFor = async (
  predicate: () => boolean,
  timeoutMs: number,
  label: string,
): Promise<void> => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(`timed out waiting for ${label}`);
};

export const unwrap = <T,>(
  result:
    | { readonly ok: true; readonly value: T }
    | { readonly ok: false; readonly error: unknown },
): T => {
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.value;
};

export const syncRealtimeAuth = async (
  client: ReturnType<typeof createSupabaseAuthClient>,
): Promise<void> => {
  const sessionResult = await client.auth.getSession();
  const accessToken = sessionResult.data.session?.access_token;
  if (accessToken === undefined) throw new Error("missing access token for realtime auth sync");
  await client.realtime.setAuth(accessToken);
};

export const readRealtimeCatalogReadiness = async (): Promise<
  z.infer<typeof catalogReadinessSchema>
> =>
  catalogReadinessSchema.parse(
    JSON.parse(
      await runPsql(`
select json_build_object(
  'journalsColumns', (
    select coalesce(array_agg(attributes.attname order by attributes.attnum), array[]::text[])
      from pg_catalog.pg_publication_rel as publication_rel
      join pg_catalog.pg_class as classes on classes.oid = publication_rel.prrelid
      join pg_catalog.pg_namespace as namespaces on namespaces.oid = classes.relnamespace
      join pg_catalog.pg_attribute as attributes on attributes.attrelid = classes.oid
       and attributes.attnum = any (publication_rel.prattrs)
     where namespaces.nspname = 'public'
       and classes.relname = 'journals'
       and publication_rel.prpubid = (select oid from pg_catalog.pg_publication where pubname = 'supabase_realtime')
  ),
  'reactionStatsPublished', exists (
    select 1
      from pg_catalog.pg_publication_tables
     where pubname = 'supabase_realtime'
       and schemaname = 'public'
       and tablename = 'journal_reaction_stats'
  )
)::text;
`),
    ),
  );

export const waitForRealtimeCatalogReady = async (): Promise<
  z.infer<typeof catalogReadinessSchema>
> => {
  const deadline = Date.now() + 5_000;
  const expectedColumns = ["id", "declaration_id", "body", "created_at", "version"];
  let latestState = await readRealtimeCatalogReadiness();
  while (Date.now() < deadline) {
    const ready =
      JSON.stringify(latestState.journalsColumns) === JSON.stringify(expectedColumns) &&
      latestState.reactionStatsPublished;
    if (ready) return latestState;
    await new Promise((resolve) => setTimeout(resolve, 25));
    latestState = await readRealtimeCatalogReadiness();
  }
  throw new Error("timed out waiting for realtime publication catalog readiness");
};

export const sortKeys = (value: Record<string, unknown>): string[] =>
  [...Object.keys(value)].sort();

export const randomDeclarationId = (): string => randomUUID();

export const cleanupSubscriptions = async (subscriptions: readonly ManagedSubscription[]) => {
  await Promise.allSettled(subscriptions.map((subscription) => subscription.unsubscribe()));
};

export const cleanupRealtimeClients = async (input: {
  readonly mainOwnerClient: ReturnType<typeof createSupabaseAuthClient>;
  readonly ownerClient: ReturnType<typeof createSupabaseAuthClient>;
  readonly viewerAClient: ReturnType<typeof createSupabaseAuthClient>;
  readonly viewerBClient: ReturnType<typeof createSupabaseAuthClient>;
}) => {
  const remainingChannels = {
    mainOwner: input.mainOwnerClient.realtime.getChannels().length,
    owner: input.ownerClient.realtime.getChannels().length,
    viewerA: input.viewerAClient.realtime.getChannels().length,
    viewerB: input.viewerBClient.realtime.getChannels().length,
  };
  await input.mainOwnerClient.auth.signOut();
  await input.ownerClient.auth.signOut();
  await input.viewerAClient.auth.signOut();
  await input.viewerBClient.auth.signOut();
  ensure(
    remainingChannels.mainOwner === 0 &&
      remainingChannels.owner === 0 &&
      remainingChannels.viewerA === 0 &&
      remainingChannels.viewerB === 0,
    `realtime cleanup leaked channels: ${JSON.stringify(remainingChannels)}`,
  );
};

export const assertRealtimeSummary = (summary: {
  readonly payloadKeys: RawPayloadSink;
  readonly viewerA:
    | {
        readonly caller_reaction: string | null;
        readonly version: number;
        readonly doubt_count: number;
      }
    | undefined;
  readonly viewerB:
    | {
        readonly caller_reaction: string | null;
        readonly version: number;
        readonly doubt_count: number;
      }
    | undefined;
}) => {
  ensure(
    summary.viewerA?.caller_reaction === "doubt",
    "viewer A did not observe caller reaction replace",
  );
  ensure(summary.viewerB?.caller_reaction === null, "viewer B leaked caller reaction");
  ensure(
    summary.viewerA?.version === 3 && summary.viewerB?.version === 3,
    "realtime versions did not converge to 3",
  );
  ensure(
    summary.viewerA?.doubt_count === 1 && summary.viewerB?.doubt_count === 1,
    "aggregate counts did not converge after reconnect",
  );
  ensure(
    !summary.payloadKeys.journalKeys.some((keys) => keys.includes("owner_id")),
    "raw journal realtime payload leaked owner_id",
  );
  ensure(
    !summary.payloadKeys.statsKeys.some(
      (keys) => keys.includes("owner_id") || keys.includes("reactor_id"),
    ),
    "reaction stats realtime payload leaked raw ids",
  );
};

export const buildRealtimeSummary = (input: {
  readonly catalogReadiness: Awaited<ReturnType<typeof waitForRealtimeCatalogReady>>;
  readonly declarationId: string;
  readonly ownerActorId: string;
  readonly ownerState: SubscriptionState;
  readonly payloadKeys: RawPayloadSink;
  readonly postedJournalId: string;
  readonly readinessAttempts: readonly Record<string, unknown>[];
  readonly viewerAState: SubscriptionState;
  readonly viewerBState: SubscriptionState;
}) => ({
  catalogReadiness: input.catalogReadiness,
  declarationId: input.declarationId,
  ownerActorId: input.ownerActorId,
  ownerSnapshots: input.ownerState.snapshots.length,
  payloadKeys: input.payloadKeys,
  postedJournalId: input.postedJournalId,
  readinessAttempts: input.readinessAttempts,
  realtimeStatuses: { viewerA: input.viewerAState.statuses, viewerB: input.viewerBState.statuses },
  viewerA: latest(input.viewerAState)[0],
  viewerB: latest(input.viewerBState)[0],
});

export const assertRealtimeMismatch = (summary: {
  readonly viewerB: { readonly version: number } | undefined;
}) => {
  ensure(summary.viewerB?.version === 4, "probe mismatch expected viewer B version 4");
};
