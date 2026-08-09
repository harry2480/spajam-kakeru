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
import {
  createImageBytes,
  createServiceRoleClient,
  ensure,
  readBackendEvidenceConfiguration,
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

export const runBackendEvidenceConcurrency = async (): Promise<Record<string, unknown>> => {
  const configuration = readBackendEvidenceConfiguration();
  const ownerClient = createSupabaseAuthClient(configuration);
  const aliceClient = createSupabaseAuthClient(configuration);
  const bobClient = createSupabaseAuthClient(configuration);
  const serviceClient = createServiceRoleClient(configuration);

  try {
    const owner = unwrap(
      await createAuthAdapter(createSupabaseAuthTransport(ownerClient)).ensureAnonymousActor({
        requestId: "98100000-0000-0000-0000-000000000001",
      }),
    );
    await createAuthAdapter(createSupabaseAuthTransport(aliceClient)).ensureAnonymousActor({
      requestId: "98100000-0000-0000-0000-000000000002",
    });
    await createAuthAdapter(createSupabaseAuthTransport(bobClient)).ensureAnonymousActor({
      requestId: "98100000-0000-0000-0000-000000000003",
    });

    const ownerDeclarations = createDeclarationsAdapter(
      createSupabaseDeclarationsTransport(ownerClient),
    );
    const aliceBetting = createBettingAdapter(createSupabaseBettingTransport(aliceClient));
    const bobBetting = createBettingAdapter(createSupabaseBettingTransport(bobClient));
    const ownerEvidence = createEvidenceAdapter(createSupabaseEvidenceTransport(ownerClient));

    const reviewed = unwrap(
      await ownerDeclarations.reviewDeclaration({
        body: "今週中にジムへ行く",
        deadlineKind: "this_sunday_2359_jst",
        requestId: "98100000-0000-0000-0000-000000000010",
      }),
    );
    unwrap(
      await ownerDeclarations.publishDeclaration({
        declarationId: reviewed.declarationId,
        requestId: "98100000-0000-0000-0000-000000000011",
      }),
    );
    unwrap(
      await aliceBetting.placeBet({
        amount: 137,
        declarationId: reviewed.declarationId,
        requestId: "98100000-0000-0000-0000-000000000020",
        side: "do",
      }),
    );
    unwrap(
      await bobBetting.placeBet({
        amount: 263,
        declarationId: reviewed.declarationId,
        requestId: "98100000-0000-0000-0000-000000000021",
        side: "no",
      }),
    );
    const upload = unwrap(
      await ownerEvidence.uploadEvidenceObject({
        body: createImageBytes(),
        contentType: "image/jpeg",
        declarationId: reviewed.declarationId,
        ownerId: owner.actorId,
        requestId: "98100000-0000-0000-0000-000000000030",
      }),
    );
    unwrap(
      await ownerEvidence.submitEvidence({
        declarationId: reviewed.declarationId,
        objectPath: upload.objectPath,
        requestId: "98100000-0000-0000-0000-000000000031",
      }),
    );

    const judgeResults = await Promise.all(
      Array.from({ length: 10 }, (_, index) =>
        ownerEvidence.judgeDeclaration({
          declarationId: reviewed.declarationId,
          requestId: `98100000-0000-0000-0000-${(40 + index).toString().padStart(12, "0")}`,
        }),
      ),
    );
    ensure(
      judgeResults.every((result) => result.ok),
      "expected all concurrent judge calls to succeed",
    );
    const settledResults = judgeResults.filter(
      (result): result is Extract<typeof result, { readonly ok: true }> => result.ok,
    );
    ensure(
      settledResults.every(
        (result) => result.value.transactionId === settledResults[0]?.value.transactionId,
      ),
      "expected one settlement transaction id across concurrent judge calls",
    );

    const resultRows = await serviceClient
      .from("declaration_results")
      .select("declaration_id", { count: "exact", head: true })
      .eq("declaration_id", reviewed.declarationId);
    const transactionRows = await serviceClient
      .from("declaration_results")
      .select("transaction_id")
      .eq("declaration_id", reviewed.declarationId);
    ensure(resultRows.count === 1, `expected exactly one result row, got ${resultRows.count}`);
    ensure(
      transactionRows.data?.length === 1,
      `expected exactly one stored transaction row, got ${transactionRows.data?.length ?? 0}`,
    );

    const graceReviewed = unwrap(
      await ownerDeclarations.reviewDeclaration({
        body: "明日までに報告する",
        deadlineKind: "in_3_days",
        requestId: "98100000-0000-0000-0000-000000000060",
      }),
    );
    unwrap(
      await ownerDeclarations.publishDeclaration({
        declarationId: graceReviewed.declarationId,
        requestId: "98100000-0000-0000-0000-000000000061",
      }),
    );
    const preGraceJudge = await ownerEvidence.judgeDeclaration({
      declarationId: graceReviewed.declarationId,
      requestId: "98100000-0000-0000-0000-000000000062",
    });
    ensure(!preGraceJudge.ok, "judge before evidence/grace unexpectedly succeeded");
    await updateDeclarationDueAt({
      declarationId: graceReviewed.declarationId,
      dueAtIso: new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString(),
      serviceClient,
    });
    const retryJudge = unwrap(
      await ownerEvidence.judgeDeclaration({
        declarationId: graceReviewed.declarationId,
        requestId: "98100000-0000-0000-0000-000000000063",
      }),
    );
    const retryResultCount = await serviceClient
      .from("declaration_results")
      .select("declaration_id", { count: "exact", head: true })
      .eq("declaration_id", graceReviewed.declarationId);
    ensure(
      retryResultCount.count === 1,
      `expected one grace result row, got ${retryResultCount.count}`,
    );

    return {
      concurrentJudgeOutcome: settledResults[0]?.value.outcome ?? null,
      concurrentJudgeTransactionId: settledResults[0]?.value.transactionId ?? null,
      concurrentJudgeUniqueTransactions: new Set(
        settledResults.map((result) => result.value.transactionId),
      ).size,
      preGraceJudge,
      retryJudge,
      resultRowCount: resultRows.count,
      retryResultRowCount: retryResultCount.count,
    };
  } finally {
    await ownerClient.auth.signOut();
    await aliceClient.auth.signOut();
    await bobClient.auth.signOut();
  }
};

export const main = async (): Promise<void> => {
  console.log(JSON.stringify(await runBackendEvidenceConcurrency(), null, 2));
};

if (
  process.argv[1] !== undefined &&
  basename(process.argv[1]) === "backend-evidence-concurrency.mts"
) {
  await main();
}
