import { getMyProfileResponseSchema } from "../src/backend/auth/contracts.ts";
import type { AuthConfiguration } from "../src/backend/auth/index.ts";
import {
  createAuthAdapter,
  createSupabaseAuthClient,
  createSupabaseAuthTransport,
} from "../src/backend/auth/index.ts";
import {
  createBettingAdapter,
  createSupabaseBettingTransport,
} from "../src/backend/betting/index.ts";
import {
  createDeclarationsAdapter,
  createSupabaseDeclarationsTransport,
} from "../src/backend/declarations/index.ts";
import {
  expectDeniedQuery,
  expectMyBet,
  expectStableCodeError,
  unwrap,
} from "./backend-betting-smoke-runtime-support.ts";
import {
  createBettingSmokeSummary,
  verifyBettingSmokeSummary,
} from "./backend-betting-smoke-support.ts";

type BettingSmokeClients = {
  readonly altOwnerClient: ReturnType<typeof createSupabaseAuthClient>;
  readonly bettorClient: ReturnType<typeof createSupabaseAuthClient>;
  readonly otherClient: ReturnType<typeof createSupabaseAuthClient>;
  readonly ownerClient: ReturnType<typeof createSupabaseAuthClient>;
};

export const createBettingSmokeClients = (
  configuration: AuthConfiguration,
): BettingSmokeClients => ({
  altOwnerClient: createSupabaseAuthClient(configuration),
  bettorClient: createSupabaseAuthClient(configuration),
  otherClient: createSupabaseAuthClient(configuration),
  ownerClient: createSupabaseAuthClient(configuration),
});

export const signOutBettingSmokeClients = async (clients: BettingSmokeClients): Promise<void> => {
  await clients.ownerClient.auth.signOut();
  await clients.bettorClient.auth.signOut();
  await clients.otherClient.auth.signOut();
  await clients.altOwnerClient.auth.signOut();
};

export const executeBettingSmokeScenario = async (
  clients: BettingSmokeClients,
  options: { readonly probeMismatch?: boolean } = {},
): Promise<
  | { readonly ok: true; readonly summary: ReturnType<typeof createBettingSmokeSummary> }
  | { readonly ok: false; readonly error: Record<string, unknown> }
> => {
  const ownerAuthAdapter = createAuthAdapter(createSupabaseAuthTransport(clients.ownerClient));
  const bettorAuthAdapter = createAuthAdapter(createSupabaseAuthTransport(clients.bettorClient));
  const otherAuthAdapter = createAuthAdapter(createSupabaseAuthTransport(clients.otherClient));
  const altOwnerAuthAdapter = createAuthAdapter(
    createSupabaseAuthTransport(clients.altOwnerClient),
  );
  const ownerDeclarationsAdapter = createDeclarationsAdapter(
    createSupabaseDeclarationsTransport(clients.ownerClient),
  );
  const altOwnerDeclarationsAdapter = createDeclarationsAdapter(
    createSupabaseDeclarationsTransport(clients.altOwnerClient),
  );
  const ownerBettingAdapter = createBettingAdapter(
    createSupabaseBettingTransport(clients.ownerClient),
  );
  const bettorBettingAdapter = createBettingAdapter(
    createSupabaseBettingTransport(clients.bettorClient),
  );
  const owner = unwrap(
    await ownerAuthAdapter.ensureAnonymousActor({
      requestId: "96000000-0000-0000-0000-000000000001",
    }),
  );
  const bettor = unwrap(
    await bettorAuthAdapter.ensureAnonymousActor({
      requestId: "96000000-0000-0000-0000-000000000002",
    }),
  );
  await otherAuthAdapter.ensureAnonymousActor({
    requestId: "96000000-0000-0000-0000-000000000003",
  });
  await altOwnerAuthAdapter.ensureAnonymousActor({
    requestId: "96000000-0000-0000-0000-000000000004",
  });
  const reviewed = unwrap(
    await ownerDeclarationsAdapter.reviewDeclaration({
      body: "今週中にジムへ行く",
      deadlineKind: "this_sunday_2359_jst",
      requestId: "96000000-0000-0000-0000-000000000010",
    }),
  );
  const altReviewed = unwrap(
    await altOwnerDeclarationsAdapter.reviewDeclaration({
      body: "今月末までにレポートを提出する",
      deadlineKind: "end_of_month_jst",
      requestId: "96000000-0000-0000-0000-000000000011",
    }),
  );
  unwrap(
    await ownerDeclarationsAdapter.publishDeclaration({
      declarationId: reviewed.declarationId,
      requestId: "96000000-0000-0000-0000-000000000020",
    }),
  );
  unwrap(
    await altOwnerDeclarationsAdapter.publishDeclaration({
      declarationId: altReviewed.declarationId,
      requestId: "96000000-0000-0000-0000-000000000021",
    }),
  );
  const placeBet = unwrap(
    await bettorBettingAdapter.placeBet({
      amount: 137,
      declarationId: reviewed.declarationId,
      requestId: "96000000-0000-0000-0000-000000000030",
      side: "do",
    }),
  );
  const replayBet = unwrap(
    await bettorBettingAdapter.placeBet({
      amount: 137,
      declarationId: reviewed.declarationId,
      requestId: "96000000-0000-0000-0000-000000000030",
      side: "do",
    }),
  );
  const myBet = expectMyBet(
    unwrap(
      await bettorBettingAdapter.getMyBet({
        declarationId: reviewed.declarationId,
      }),
    ),
  );
  const ownerMyBet = unwrap(
    await ownerBettingAdapter.getMyBet({
      declarationId: reviewed.declarationId,
    }),
  );
  const selfBet = expectStableCodeError(
    await ownerBettingAdapter.placeBet({
      amount: 50,
      declarationId: reviewed.declarationId,
      requestId: "96000000-0000-0000-0000-000000000031",
      side: "no",
    }),
  );
  const repeatBet = expectStableCodeError(
    await bettorBettingAdapter.placeBet({
      amount: 25,
      declarationId: reviewed.declarationId,
      requestId: "96000000-0000-0000-0000-000000000032",
      side: "no",
    }),
  );
  const invalidAmount = expectStableCodeError(
    await bettorBettingAdapter.placeBet({
      amount: 1.5,
      declarationId: altReviewed.declarationId,
      requestId: "96000000-0000-0000-0000-000000000033",
      side: "no",
    }),
  );
  const overBalance = expectStableCodeError(
    await bettorBettingAdapter.placeBet({
      amount: 1064,
      declarationId: altReviewed.declarationId,
      requestId: "96000000-0000-0000-0000-000000000034",
      side: "no",
    }),
  );
  const invalidSide = expectStableCodeError(
    await bettorBettingAdapter.placeBet({
      amount: 50,
      declarationId: altReviewed.declarationId,
      requestId: "96000000-0000-0000-0000-000000000035",
      side: "maybe",
    }),
  );
  const card = unwrap(
    await ownerDeclarationsAdapter.getDeclarationCard({
      declarationId: reviewed.declarationId,
    }),
  );
  const bettorProfile = await createSupabaseAuthTransport(clients.bettorClient).rpc.getMyProfile();

  if (bettorProfile.error !== null) {
    return {
      ok: false,
      error: {
        details: bettorProfile.error.message,
        kind: "unexpected_smoke_failure",
      },
    };
  }

  const parsedBettorProfile = getMyProfileResponseSchema.parse(bettorProfile.data);

  if (!parsedBettorProfile.ok) {
    return {
      ok: false,
      error: {
        details: JSON.stringify(parsedBettorProfile),
        kind: "unexpected_smoke_failure",
      },
    };
  }

  const ownerRawQuery = await clients.ownerClient.from("bets").select("*");
  const otherRawQuery = await clients.otherClient.from("bets").select("*");
  const summary = createBettingSmokeSummary({
    bettorBalance: parsedBettorProfile.balance,
    bettorId: bettor.actorId,
    card,
    invalidAmount,
    invalidSide,
    myBet,
    otherRawDenied: expectDeniedQuery(otherRawQuery),
    overBalance,
    ownerId: owner.actorId,
    ownerMyBet,
    ownerRawDenied: expectDeniedQuery(ownerRawQuery),
    placeBet,
    replayBet,
    repeatBet,
    selfBet,
  });
  const verification = verifyBettingSmokeSummary(summary, options);

  if (!verification.ok) {
    return {
      ok: false,
      error: verification.error,
    };
  }

  return {
    ok: true,
    summary: verification.value,
  };
};
