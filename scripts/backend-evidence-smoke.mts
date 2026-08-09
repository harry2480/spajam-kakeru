import { basename } from "node:path";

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
  createEvidenceAdapter,
  createSupabaseEvidenceTransport,
} from "../src/backend/evidence/index.ts";
import { runStorageSubmissionChecks } from "./backend-evidence-smoke-storage.ts";
import {
  createServiceRoleClient,
  ensure,
  readBackendEvidenceConfiguration,
  readUserBalance,
  updateDeclarationDueAt,
} from "./backend-evidence-support.ts";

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

export const runBackendEvidenceSmoke = async (): Promise<Record<string, unknown>> => {
  const configuration = readBackendEvidenceConfiguration();
  const ownerClient = createSupabaseAuthClient(configuration);
  const aliceClient = createSupabaseAuthClient(configuration);
  const bobClient = createSupabaseAuthClient(configuration);
  const viewerClient = createSupabaseAuthClient(configuration);
  const serviceClient = createServiceRoleClient(configuration);

  try {
    const owner = unwrap(
      await createAuthAdapter(createSupabaseAuthTransport(ownerClient)).ensureAnonymousActor({
        requestId: "98000000-0000-0000-0000-000000000001",
      }),
    );
    const alice = unwrap(
      await createAuthAdapter(createSupabaseAuthTransport(aliceClient)).ensureAnonymousActor({
        requestId: "98000000-0000-0000-0000-000000000002",
      }),
    );
    const bob = unwrap(
      await createAuthAdapter(createSupabaseAuthTransport(bobClient)).ensureAnonymousActor({
        requestId: "98000000-0000-0000-0000-000000000003",
      }),
    );
    await createAuthAdapter(createSupabaseAuthTransport(viewerClient)).ensureAnonymousActor({
      requestId: "98000000-0000-0000-0000-000000000004",
    });

    const ownerDeclarations = createDeclarationsAdapter(
      createSupabaseDeclarationsTransport(ownerClient),
    );
    const aliceBetting = createBettingAdapter(createSupabaseBettingTransport(aliceClient));
    const bobBetting = createBettingAdapter(createSupabaseBettingTransport(bobClient));
    const ownerEvidence = createEvidenceAdapter(createSupabaseEvidenceTransport(ownerClient));
    const viewerEvidence = createEvidenceAdapter(createSupabaseEvidenceTransport(viewerClient));

    const reviewed = unwrap(
      await ownerDeclarations.reviewDeclaration({
        body: "今週中にジムへ行く",
        deadlineKind: "this_sunday_2359_jst",
        requestId: "98000000-0000-0000-0000-000000000010",
      }),
    );
    unwrap(
      await ownerDeclarations.publishDeclaration({
        declarationId: reviewed.declarationId,
        requestId: "98000000-0000-0000-0000-000000000011",
      }),
    );
    unwrap(
      await aliceBetting.placeBet({
        amount: 137,
        declarationId: reviewed.declarationId,
        requestId: "98000000-0000-0000-0000-000000000020",
        side: "do",
      }),
    );
    unwrap(
      await bobBetting.placeBet({
        amount: 263,
        declarationId: reviewed.declarationId,
        requestId: "98000000-0000-0000-0000-000000000021",
        side: "no",
      }),
    );

    const storageChecks = await runStorageSubmissionChecks({
      declarationId: reviewed.declarationId,
      ownerClient,
      ownerEvidence,
      ownerId: owner.actorId,
      viewerClient,
      viewerEvidence,
    });

    unwrap(
      await ownerEvidence.submitEvidence({
        declarationId: reviewed.declarationId,
        objectPath: storageChecks.upload.objectPath,
        requestId: "98000000-0000-0000-0000-000000000052",
      }),
    );
    const achievedJudge = unwrap(
      await ownerEvidence.judgeDeclaration({
        declarationId: reviewed.declarationId,
        requestId: "98000000-0000-0000-0000-000000000053",
      }),
    );
    const ownerSignedUrlAfterSettlement = unwrap(
      await ownerEvidence.createSignedEvidenceUrl({
        objectPath: storageChecks.upload.objectPath,
      }),
    );
    const viewerSignedUrlAfterSettlement = await viewerEvidence.createSignedEvidenceUrl({
      objectPath: storageChecks.upload.objectPath,
    });
    ensure(
      !viewerSignedUrlAfterSettlement.ok,
      "viewer signed URL unexpectedly succeeded after settlement",
    );

    const graceReviewed = unwrap(
      await ownerDeclarations.reviewDeclaration({
        body: "明日までに報告する",
        deadlineKind: "in_3_days",
        requestId: "98000000-0000-0000-0000-000000000060",
      }),
    );
    unwrap(
      await ownerDeclarations.publishDeclaration({
        declarationId: graceReviewed.declarationId,
        requestId: "98000000-0000-0000-0000-000000000061",
      }),
    );
    await updateDeclarationDueAt({
      declarationId: graceReviewed.declarationId,
      dueAtIso: new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString(),
      serviceClient,
    });
    const failedJudge = unwrap(
      await ownerEvidence.judgeDeclaration({
        declarationId: graceReviewed.declarationId,
        requestId: "98000000-0000-0000-0000-000000000062",
      }),
    );

    const aliceBalance = await readUserBalance(aliceClient);
    const bobBalance = await readUserBalance(bobClient);
    const resultCount = await serviceClient
      .from("declaration_results")
      .select("declaration_id", { count: "exact", head: true })
      .eq("declaration_id", reviewed.declarationId);
    ensure(resultCount.count === 1, `expected one result row, got ${resultCount.count}`);

    return {
      achievedJudge,
      aliceActorId: alice.actorId,
      aliceBalance,
      bobActorId: bob.actorId,
      bobBalance,
      failedJudge,
      invalidMimeUpload: storageChecks.invalidMimeUpload.error?.message ?? null,
      invalidPathSubmit: storageChecks.invalidPathSubmit,
      missingObjectSubmit: storageChecks.missingObjectSubmit,
      otherOwnerSubmit: storageChecks.otherOwnerSubmit,
      oversizedUpload: storageChecks.oversizedUpload.error?.message ?? null,
      ownerSignedUrlExpiresAt: storageChecks.ownerSignedUrl.expiresAt,
      ownerSignedUrlExpiresInSeconds: storageChecks.ownerSignedUrl.expiresInSeconds,
      ownerSignedUrlAfterSettlementExpiresAt: ownerSignedUrlAfterSettlement.expiresAt,
      secondUpload: storageChecks.secondUpload.error?.message ?? null,
      settledViewerSignedUrlDenied: !viewerSignedUrlAfterSettlement.ok,
      unsettledViewerSignedUrlDenied: true,
      updateUpload: storageChecks.updateUpload.error?.message ?? "no_error_object_still_present",
      deleteUpload: storageChecks.deleteUpload.error?.message ?? "no_error_object_still_present",
    };
  } finally {
    await ownerClient.auth.signOut();
    await aliceClient.auth.signOut();
    await bobClient.auth.signOut();
    await viewerClient.auth.signOut();
  }
};

export const main = async (): Promise<void> => {
  console.log(JSON.stringify(await runBackendEvidenceSmoke(), null, 2));
};

if (process.argv[1] !== undefined && basename(process.argv[1]) === "backend-evidence-smoke.mts") {
  await main();
}
