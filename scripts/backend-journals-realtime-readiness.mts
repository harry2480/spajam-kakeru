import { randomUUID } from "node:crypto";

import type { createSupabaseAuthClient } from "../src/backend/auth/index.ts";
import { createAuthAdapter, createSupabaseAuthTransport } from "../src/backend/auth/index.ts";
import {
  createDeclarationsAdapter,
  createSupabaseDeclarationsTransport,
} from "../src/backend/declarations/index.ts";
import {
  createJournalsAdapter,
  createSupabaseJournalsTransport,
} from "../src/backend/journals/index.ts";
import {
  type HeartbeatAttemptRecord,
  runRealtimeHeartbeatAttempts,
} from "./backend-journals-realtime-heartbeat-driver.mts";
import {
  subscribeDeclaration,
  waitForRealtimeSubscribersReady,
} from "./backend-journals-realtime-subscriptions.mts";
import {
  cleanupSubscriptions,
  ensure,
  type LiveSubscription,
  makeSubscriptionState,
  type RawPayloadSink,
  type SnapshotEvent,
  type SubscriptionState,
  syncRealtimeAuth,
  unwrap,
} from "./backend-journals-realtime-support.mts";

type HeartbeatAttemptContext = {
  readonly ownerClient: ReturnType<typeof createSupabaseAuthClient>;
  readonly subscriptions: readonly LiveSubscription[];
  readonly viewerAState: SubscriptionState;
  readonly viewerBState: SubscriptionState;
};

const findSnapshotObservedAtMs = (
  events: readonly SnapshotEvent[],
  journalId: string,
): number | null => {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index];
    if (event?.entries[0]?.id === journalId) {
      return event.observedAtMs;
    }
  }

  return null;
};

const findRawJournalObservedAtMs = (sink: RawPayloadSink, journalId: string): number | null => {
  for (let index = sink.journalEvents.length - 1; index >= 0; index -= 1) {
    const event = sink.journalEvents[index];
    if (event?.journalId === journalId) {
      return event.observedAtMs;
    }
  }

  return null;
};

export const proveHeartbeatReadiness = async (input: {
  readonly createAttemptOwnerClient: () => ReturnType<typeof createSupabaseAuthClient>;
  readonly payloadKeys: RawPayloadSink;
  readonly probeCallbackDisabled?: boolean;
  readonly totalDeadlineMs?: number;
  readonly perAttemptWindowMs?: number;
  readonly viewerAClient: ReturnType<typeof createSupabaseAuthClient>;
  readonly viewerBClient: ReturnType<typeof createSupabaseAuthClient>;
}): Promise<readonly HeartbeatAttemptRecord[]> => {
  const contexts = new Map<string, HeartbeatAttemptContext>();
  const perAttemptWindowMs = input.perAttemptWindowMs ?? 4_000;
  const totalDeadlineMs = input.totalDeadlineMs ?? 30_000;

  try {
    return await runRealtimeHeartbeatAttempts({
      async createAttempt(seed) {
        const ownerClient = input.createAttemptOwnerClient();
        unwrap(
          await createAuthAdapter(createSupabaseAuthTransport(ownerClient)).ensureAnonymousActor({
            requestId: randomUUID(),
          }),
        );
        await syncRealtimeAuth(ownerClient);
        const declarationsAdapter = createDeclarationsAdapter(
          createSupabaseDeclarationsTransport(ownerClient),
        );
        const journalsAdapter = createJournalsAdapter(createSupabaseJournalsTransport(ownerClient));
        const reviewed = unwrap(
          await declarationsAdapter.reviewDeclaration({
            body: `sentinel heartbeat declaration ${seed.index + 1}`,
            deadlineKind: "this_sunday_2359_jst",
            requestId: randomUUID(),
          }),
        );
        unwrap(
          await declarationsAdapter.publishDeclaration({
            declarationId: reviewed.declarationId,
            requestId: randomUUID(),
          }),
        );

        const viewerAState = makeSubscriptionState();
        const viewerBState = makeSubscriptionState();
        const subscriptions = [
          subscribeDeclaration(
            input.viewerAClient,
            reviewed.declarationId,
            viewerAState,
            !input.probeCallbackDisabled,
          ),
          subscribeDeclaration(input.viewerBClient, reviewed.declarationId, viewerBState, true),
        ] as const;
        contexts.set(seed.attemptId, { ownerClient, subscriptions, viewerAState, viewerBState });

        await waitForRealtimeSubscribersReady({
          payloadKeys: input.payloadKeys,
          timeoutMs: perAttemptWindowMs,
          viewerAState,
          viewerBState,
        });

        const posted = unwrap(
          await journalsAdapter.postJournal({
            body: `sentinel heartbeat attempt ${seed.attemptId} at ${seed.startedAtIso}`,
            declarationId: reviewed.declarationId,
            requestId: randomUUID(),
          }),
        );

        return {
          attemptId: seed.attemptId,
          declarationId: reviewed.declarationId,
          journalId: posted.journalId,
          startedAtIso: seed.startedAtIso,
          startedAtMs: seed.startedAtMs,
        };
      },
      async cleanupAttempt(attempt) {
        const context = contexts.get(attempt.attemptId);
        if (context === undefined) {
          return;
        }
        contexts.delete(attempt.attemptId);
        await cleanupSubscriptions(context.subscriptions);
        ensure(
          context.ownerClient.realtime.getChannels().length === 0,
          "heartbeat owner client leaked channels",
        );
        await context.ownerClient.auth.signOut();
      },
      now: Date.now,
      observeAttempt(attempt) {
        const context = contexts.get(attempt.attemptId);
        if (context === undefined) {
          return {
            rawObservedAtMs: null,
            viewerAObservedAtMs: null,
            viewerBObservedAtMs: null,
          };
        }

        return {
          rawObservedAtMs: findRawJournalObservedAtMs(input.payloadKeys, attempt.journalId),
          viewerAObservedAtMs: findSnapshotObservedAtMs(
            context.viewerAState.snapshotEvents,
            attempt.journalId,
          ),
          viewerBObservedAtMs: findSnapshotObservedAtMs(
            context.viewerBState.snapshotEvents,
            attempt.journalId,
          ),
        };
      },
      perAttemptWindowMs,
      sleep: async (ms) => {
        await new Promise((resolve) => setTimeout(resolve, ms));
      },
      totalDeadlineMs,
    });
  } finally {
    ensure(contexts.size === 0, `heartbeat readiness leaked ${contexts.size} attempt contexts`);
  }
};
