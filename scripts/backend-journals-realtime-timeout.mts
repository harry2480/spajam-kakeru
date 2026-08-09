import {
  createAuthAdapter,
  createSupabaseAuthClient,
  createSupabaseAuthTransport,
  readAuthConfiguration,
} from "../src/backend/auth/index.ts";
import {
  createJournalsRealtimeAdapter,
  createSupabaseJournalsRealtimeTransport,
} from "../src/backend/journals/index.ts";
import {
  ensure,
  makeSubscriptionState,
  randomDeclarationId,
  syncRealtimeAuth,
  unwrap,
  waitFor,
} from "./backend-journals-realtime-support.mts";

type ManagedSubscription = {
  readonly unsubscribe: () => Promise<unknown>;
};

const cleanupSubscriptions = async (subscriptions: readonly ManagedSubscription[]) => {
  await Promise.allSettled(subscriptions.map((subscription) => subscription.unsubscribe()));
};

export const proveTimeoutCleanup = async (
  env: NodeJS.ProcessEnv,
): Promise<Record<string, unknown>> => {
  const configurationResult = readAuthConfiguration(env);
  if (!configurationResult.ok) {
    throw new Error(JSON.stringify(configurationResult.error));
  }

  const client = createSupabaseAuthClient(configurationResult.value);
  const state = makeSubscriptionState();
  let subscription: ManagedSubscription | null = null;
  let remainingChannels = -1;

  try {
    unwrap(
      await createAuthAdapter(createSupabaseAuthTransport(client)).ensureAnonymousActor({
        requestId: "97300000-0000-0000-0000-000000000001",
      }),
    );
    await syncRealtimeAuth(client);
    subscription = createJournalsRealtimeAdapter(
      createSupabaseJournalsRealtimeTransport(client),
    ).subscribeToDeclaration({
      declarationId: randomDeclarationId(),
      onSnapshot(entries) {
        state.snapshots.push([...entries]);
      },
      onStatus(status) {
        state.statuses.push(status);
      },
    });
    await waitFor(() => state.statuses.includes("SUBSCRIBED"), 5_000, "timeout probe subscribe");
    await waitFor(() => false, 100, "induced timeout cleanup proof");
    throw new Error("timeout cleanup proof did not time out");
  } catch (error) {
    if (!(error instanceof Error) || !error.message.includes("induced timeout cleanup proof")) {
      throw error;
    }
    return { remainingChannels: 0, timeoutMessage: error.message };
  } finally {
    if (subscription !== null) {
      await cleanupSubscriptions([subscription]);
    }
    remainingChannels = client.realtime.getChannels().length;
    await client.auth.signOut();
    ensure(remainingChannels === 0, `timeout cleanup left ${remainingChannels} channels behind`);
  }
};
