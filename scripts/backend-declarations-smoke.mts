import { basename } from "node:path";

import {
  createAuthAdapter,
  createSupabaseAuthClient,
  createSupabaseAuthTransport,
  readAuthConfiguration,
} from "../src/backend/auth/index.ts";
import {
  createDeclarationsAdapter,
  createSupabaseDeclarationsTransport,
} from "../src/backend/declarations/index.ts";
import {
  createDeclarationsSmokeSummary,
  verifyDeclarationsSmokeSummary,
} from "./backend-declarations-smoke-support.ts";

const DECLARATIONS_SMOKE_FAILED_MARKER = "backend_declarations_smoke_failed";
const DECLARATIONS_SMOKE_OK_MARKER = "backend_declarations_smoke_ok";

type SmokeResult =
  | {
      readonly marker: typeof DECLARATIONS_SMOKE_OK_MARKER;
      readonly ok: true;
      readonly summary: ReturnType<typeof createDeclarationsSmokeSummary>;
    }
  | {
      readonly error: Record<string, unknown>;
      readonly marker: typeof DECLARATIONS_SMOKE_FAILED_MARKER;
      readonly ok: false;
    };

const unwrap = <T,>(
  result:
    | { readonly ok: true; readonly value: T }
    | { readonly ok: false; readonly error: unknown },
): T => {
  if (!result.ok) {
    throw new Error(JSON.stringify(result.error));
  }

  return result.value;
};

export const runBackendDeclarationsSmoke = async (
  env: NodeJS.ProcessEnv = process.env,
  options: {
    readonly probeMismatch?: boolean;
  } = {},
): Promise<SmokeResult> => {
  const configurationResult = readAuthConfiguration(env);

  if (!configurationResult.ok) {
    return {
      ok: false,
      marker: DECLARATIONS_SMOKE_FAILED_MARKER,
      error: configurationResult.error,
    };
  }

  const ownerClient = createSupabaseAuthClient(configurationResult.value);
  const bettorClient = createSupabaseAuthClient(configurationResult.value);

  try {
    const ownerAuthAdapter = createAuthAdapter(createSupabaseAuthTransport(ownerClient));
    const bettorAuthAdapter = createAuthAdapter(createSupabaseAuthTransport(bettorClient));
    const ownerDeclarationsAdapter = createDeclarationsAdapter(
      createSupabaseDeclarationsTransport(ownerClient),
    );
    const bettorDeclarationsAdapter = createDeclarationsAdapter(
      createSupabaseDeclarationsTransport(bettorClient),
    );
    const ownerActor = unwrap(
      await ownerAuthAdapter.ensureAnonymousActor({
        requestId: "95000000-0000-0000-0000-000000000001",
      }),
    );
    const bettorActor = unwrap(
      await bettorAuthAdapter.ensureAnonymousActor({
        requestId: "95000000-0000-0000-0000-000000000002",
      }),
    );
    const reviewApproved = unwrap(
      await ownerDeclarationsAdapter.reviewDeclaration({
        body: "今週中にジムへ行く",
        deadlineKind: "this_sunday_2359_jst",
        requestId: "95000000-0000-0000-0000-000000000010",
      }),
    );
    const prePublishCard = await bettorDeclarationsAdapter.getDeclarationCard({
      declarationId: reviewApproved.declarationId,
    });
    const reviewReplay = unwrap(
      await ownerDeclarationsAdapter.reviewDeclaration({
        body: "今週中にジムへ行く",
        deadlineKind: "this_sunday_2359_jst",
        requestId: "95000000-0000-0000-0000-000000000010",
      }),
    );
    const reviewConflict = await ownerDeclarationsAdapter.reviewDeclaration({
      body: "金曜までに履歴書を出す",
      deadlineKind: "this_sunday_2359_jst",
      requestId: "95000000-0000-0000-0000-000000000010",
    });
    const reviewRejected = unwrap(
      await bettorDeclarationsAdapter.reviewDeclaration({
        body: "やる気を出す",
        deadlineKind: "in_3_days",
        requestId: "95000000-0000-0000-0000-000000000011",
      }),
    );
    const invalidDeadline = await ownerDeclarationsAdapter.reviewDeclaration({
      body: "今月末までにレポートを提出する",
      deadlineKind: "not_a_deadline",
      requestId: "95000000-0000-0000-0000-000000000012",
    });
    const unauthorizedPublish = await bettorDeclarationsAdapter.publishDeclaration({
      declarationId: reviewApproved.declarationId,
      requestId: "95000000-0000-0000-0000-000000000020",
    });
    const publishedDeclaration = unwrap(
      await ownerDeclarationsAdapter.publishDeclaration({
        declarationId: reviewApproved.declarationId,
        requestId: "95000000-0000-0000-0000-000000000021",
      }),
    );
    const publishedCard = unwrap(
      await bettorDeclarationsAdapter.getDeclarationCard({
        declarationId: reviewApproved.declarationId,
      }),
    );
    const secondPublish = await ownerDeclarationsAdapter.publishDeclaration({
      declarationId: reviewApproved.declarationId,
      requestId: "95000000-0000-0000-0000-000000000022",
    });
    const duplicateActive = await ownerDeclarationsAdapter.reviewDeclaration({
      body: "金曜までに履歴書を出す",
      deadlineKind: "in_3_days",
      requestId: "95000000-0000-0000-0000-000000000023",
    });

    const summary = createDeclarationsSmokeSummary({
      bettor: { actorId: bettorActor.actorId, balance: bettorActor.balance },
      duplicateActive,
      invalidDeadline,
      owner: { actorId: ownerActor.actorId, balance: ownerActor.balance },
      prePublishCard,
      publishedCard,
      publishedDeclaration,
      reviewApproved,
      reviewConflict,
      reviewRejected,
      reviewReplay,
      secondPublish,
      unauthorizedPublish,
    });

    const verification = verifyDeclarationsSmokeSummary(summary, options);

    if (!verification.ok) {
      return {
        ok: false,
        marker: DECLARATIONS_SMOKE_FAILED_MARKER,
        error: verification.error,
      };
    }

    return {
      ok: true,
      marker: DECLARATIONS_SMOKE_OK_MARKER,
      summary: verification.value,
    };
  } catch (error) {
    return {
      ok: false,
      marker: DECLARATIONS_SMOKE_FAILED_MARKER,
      error: {
        details: error instanceof Error ? error.message : String(error),
        kind: "unexpected_smoke_failure",
      },
    };
  } finally {
    await ownerClient.auth.signOut();
    await bettorClient.auth.signOut();
  }
};

export const main = async (): Promise<void> => {
  const result = await runBackendDeclarationsSmoke(process.env, {
    probeMismatch: process.argv.includes("--probe-mismatch"),
  });

  if (result.ok) {
    console.log(JSON.stringify(result));
    return;
  }

  console.error(JSON.stringify(result));
  process.exitCode = 1;
};

const entrypoint = process.argv[1];

if (entrypoint !== undefined && basename(entrypoint) === "backend-declarations-smoke.mts") {
  await main();
}
