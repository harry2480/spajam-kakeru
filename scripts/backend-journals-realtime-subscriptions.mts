import type { RealtimeChannel, RealtimePostgresChangesPayload } from "@supabase/supabase-js";

import { createSupabaseAuthClient, readAuthConfiguration } from "../src/backend/auth/index.ts";
import {
  createJournalsRealtimeAdapter,
  createSupabaseJournalsRealtimeTransport,
} from "../src/backend/journals/index.ts";
import {
  type LiveSubscription,
  type RawPayloadSink,
  type SnapshotEvent,
  type SubscriptionState,
  sortKeys,
  waitFor,
} from "./backend-journals-realtime-support.mts";

const readStringField = (value: unknown, key: string): string | null => {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  for (const [fieldKey, fieldValue] of Object.entries(value)) {
    if (fieldKey === key) {
      return typeof fieldValue === "string" ? fieldValue : null;
    }
  }

  return null;
};

const snapshotEvent = (entries: SubscriptionState["snapshots"][number]): SnapshotEvent => ({
  entries,
  observedAtMs: Date.now(),
});

export const createRealtimeClients = (env: NodeJS.ProcessEnv) => {
  const configurationResult = readAuthConfiguration(env);
  if (!configurationResult.ok) {
    throw new Error(JSON.stringify(configurationResult.error));
  }

  return {
    createAttemptOwnerClient() {
      return createSupabaseAuthClient(configurationResult.value);
    },
    mainOwnerClient: createSupabaseAuthClient(configurationResult.value),
    ownerClient: createSupabaseAuthClient(configurationResult.value),
    viewerAClient: createSupabaseAuthClient(configurationResult.value),
    viewerBClient: createSupabaseAuthClient(configurationResult.value),
  };
};

export const subscribeDeclaration = (
  client: ReturnType<typeof createSupabaseAuthClient>,
  declarationId: string,
  state: SubscriptionState,
  enableSnapshots: boolean,
): LiveSubscription =>
  createJournalsRealtimeAdapter(
    createSupabaseJournalsRealtimeTransport(client),
  ).subscribeToDeclaration({
    declarationId,
    onSnapshot(entries) {
      if (enableSnapshots) {
        const snapshot = [...entries];
        state.snapshots.push(snapshot);
        state.snapshotEvents.push(snapshotEvent(snapshot));
      }
    },
    onStatus(status) {
      state.statuses.push(status);
    },
  });

export const waitForRealtimeSubscribersReady = async (input: {
  readonly payloadKeys: RawPayloadSink;
  readonly timeoutMs?: number;
  readonly viewerAState: SubscriptionState;
  readonly viewerBState: SubscriptionState;
}) => {
  await waitFor(
    () =>
      input.viewerAState.statuses.includes("SUBSCRIBED") &&
      input.viewerBState.statuses.includes("SUBSCRIBED") &&
      input.payloadKeys.statuses.includes("SUBSCRIBED"),
    input.timeoutMs ?? 5_000,
    "journal subscribers ready",
  );
};

export const subscribeRawJournalPayloads = (
  client: ReturnType<typeof createSupabaseAuthClient>,
  sink: RawPayloadSink,
): RealtimeChannel => {
  const channel = client
    .channel(`journals:raw:${Date.now().toString()}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "journals" }, (payload) => {
      const keys = sortKeys(payload.new);
      sink.journalEvents.push({
        journalId: readStringField(payload.new, "id"),
        keys,
        observedAtMs: Date.now(),
      });
      sink.journalKeys.push(keys);
    })
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "journal_reaction_stats" },
      (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
        sink.statsKeys.push(sortKeys(payload.new));
      },
    );

  channel.subscribe((status) => {
    sink.statuses.push(status);
  });

  return channel;
};
