import type { RealtimeChannel } from "@supabase/supabase-js";

import { createAuthAdapter, createSupabaseAuthTransport } from "../src/backend/auth/index.ts";
import {
  createDeclarationsAdapter,
  createSupabaseDeclarationsTransport,
} from "../src/backend/declarations/index.ts";
import {
  createJournalsAdapter,
  createSupabaseJournalsTransport,
} from "../src/backend/journals/index.ts";
import { proveHeartbeatReadiness } from "./backend-journals-realtime-readiness.mts";
import {
  createRealtimeClients,
  subscribeDeclaration,
  subscribeRawJournalPayloads,
} from "./backend-journals-realtime-subscriptions.mts";
import {
  assertRealtimeMismatch,
  assertRealtimeSummary,
  buildRealtimeSummary,
  cleanupRealtimeClients,
  cleanupSubscriptions,
  ensure,
  type LiveSubscription,
  latest,
  makeSubscriptionState,
  type RawPayloadSink,
  syncRealtimeAuth,
  unwrap,
  waitFor,
  waitForRealtimeCatalogReady,
} from "./backend-journals-realtime-support.mts";

export const runBackendJournalsRealtimeScenario = async (
  env: NodeJS.ProcessEnv,
  options: { readonly probeCallbackDisabled?: boolean; readonly probeMismatch?: boolean },
): Promise<Record<string, unknown>> => {
  const { createAttemptOwnerClient, mainOwnerClient, ownerClient, viewerAClient, viewerBClient } =
    createRealtimeClients(env);
  const ownerState = makeSubscriptionState();
  const viewerAState = makeSubscriptionState();
  const viewerBState = makeSubscriptionState();
  const subscriptions: LiveSubscription[] = [];
  const payloadKeys: RawPayloadSink = {
    journalEvents: [],
    journalKeys: [],
    statsKeys: [],
    statuses: [],
  };
  let rawChannel: RealtimeChannel | null = null;

  try {
    unwrap(
      await createAuthAdapter(createSupabaseAuthTransport(ownerClient)).ensureAnonymousActor({
        requestId: "97000000-0000-0000-0000-000000000001",
      }),
    );
    unwrap(
      await createAuthAdapter(createSupabaseAuthTransport(viewerAClient)).ensureAnonymousActor({
        requestId: "97000000-0000-0000-0000-000000000002",
      }),
    );
    unwrap(
      await createAuthAdapter(createSupabaseAuthTransport(viewerBClient)).ensureAnonymousActor({
        requestId: "97000000-0000-0000-0000-000000000003",
      }),
    );
    const mainOwnerActor = unwrap(
      await createAuthAdapter(createSupabaseAuthTransport(mainOwnerClient)).ensureAnonymousActor({
        requestId: "97000000-0000-0000-0000-000000000004",
      }),
    );
    await syncRealtimeAuth(ownerClient);
    await syncRealtimeAuth(mainOwnerClient);
    await syncRealtimeAuth(viewerAClient);
    await syncRealtimeAuth(viewerBClient);
    const catalogReadiness = await waitForRealtimeCatalogReady();
    rawChannel = subscribeRawJournalPayloads(ownerClient, payloadKeys);

    const mainDeclarationsAdapter = createDeclarationsAdapter(
      createSupabaseDeclarationsTransport(mainOwnerClient),
    );
    const mainJournalsAdapter = createJournalsAdapter(
      createSupabaseJournalsTransport(mainOwnerClient),
    );
    const viewerAJournalsAdapter = createJournalsAdapter(
      createSupabaseJournalsTransport(viewerAClient),
    );
    const readinessAttempts = await proveHeartbeatReadiness({
      createAttemptOwnerClient,
      payloadKeys,
      ...(options.probeCallbackDisabled === undefined
        ? {}
        : { probeCallbackDisabled: options.probeCallbackDisabled }),
      viewerAClient,
      viewerBClient,
    });

    const reviewed = unwrap(
      await mainDeclarationsAdapter.reviewDeclaration({
        body: "今月末までにレポートを提出する",
        deadlineKind: "end_of_month_jst",
        requestId: "97000000-0000-0000-0000-000000000010",
      }),
    );
    unwrap(
      await mainDeclarationsAdapter.publishDeclaration({
        declarationId: reviewed.declarationId,
        requestId: "97000000-0000-0000-0000-000000000020",
      }),
    );

    const mainViewerASubscription = subscribeDeclaration(
      viewerAClient,
      reviewed.declarationId,
      viewerAState,
      !options.probeCallbackDisabled,
    );
    let mainViewerBSubscription = subscribeDeclaration(
      viewerBClient,
      reviewed.declarationId,
      viewerBState,
      true,
    );
    subscriptions.push(mainViewerASubscription, mainViewerBSubscription);
    await waitFor(
      () => viewerAState.statuses.filter((status) => status === "SUBSCRIBED").length >= 1,
      5_000,
      "main viewer A subscribe",
    );
    await waitFor(
      () => viewerBState.statuses.filter((status) => status === "SUBSCRIBED").length >= 1,
      5_000,
      "main viewer B subscribe",
    );

    const postedJournal = unwrap(
      await mainJournalsAdapter.postJournal({
        body: "今日は進捗を共有する",
        declarationId: reviewed.declarationId,
        requestId: "97000000-0000-0000-0000-000000000030",
      }),
    );
    await waitFor(
      () => payloadKeys.journalKeys.some((keys) => keys.length > 0),
      5_000,
      "main raw journal payload",
    );
    await waitFor(
      () =>
        latest(viewerAState)[0]?.id === postedJournal.journalId &&
        latest(viewerBState)[0]?.id === postedJournal.journalId,
      5_000,
      "main adapter journal callback",
    );

    unwrap(
      await viewerAJournalsAdapter.reactToJournal({
        journalId: postedJournal.journalId,
        reaction: "trust",
        requestId: "97000000-0000-0000-0000-000000000040",
      }),
    );
    await waitFor(
      () => payloadKeys.statsKeys.some((keys) => keys.length > 0),
      5_000,
      "main raw reaction payload",
    );
    await waitFor(
      () => latest(viewerAState)[0]?.version === 2 && latest(viewerBState)[0]?.version === 2,
      5_000,
      "main adapter reaction callback",
    );

    await mainViewerBSubscription.unsubscribe();
    unwrap(
      await viewerAJournalsAdapter.reactToJournal({
        journalId: postedJournal.journalId,
        reaction: "doubt",
        requestId: "97000000-0000-0000-0000-000000000041",
      }),
    );
    await waitFor(
      () => latest(viewerAState)[0]?.version === 3,
      5_000,
      "viewer A callback version 3",
    );
    ensure(latest(viewerBState)[0]?.version === 2, "viewer B should stay stale while unsubscribed");

    await syncRealtimeAuth(viewerBClient);
    mainViewerBSubscription = subscribeDeclaration(
      viewerBClient,
      reviewed.declarationId,
      viewerBState,
      true,
    );
    subscriptions.push(mainViewerBSubscription);
    await waitFor(
      () => viewerBState.statuses.filter((status) => status === "SUBSCRIBED").length >= 2,
      5_000,
      "viewer B reconnect subscribe",
    );
    await mainViewerBSubscription.refetch();
    await waitFor(
      () => latest(viewerBState)[0]?.version === 3,
      5_000,
      "viewer B refetch convergence",
    );

    const summary = buildRealtimeSummary({
      catalogReadiness,
      declarationId: reviewed.declarationId,
      ownerActorId: mainOwnerActor.actorId,
      ownerState,
      payloadKeys,
      postedJournalId: postedJournal.journalId,
      readinessAttempts,
      viewerAState,
      viewerBState,
    });
    assertRealtimeSummary(summary);
    if (options.probeMismatch) assertRealtimeMismatch(summary);
    return summary;
  } finally {
    await cleanupSubscriptions(subscriptions);
    if (rawChannel !== null) await ownerClient.removeChannel(rawChannel);
    await cleanupRealtimeClients({ mainOwnerClient, ownerClient, viewerAClient, viewerBClient });
  }
};
