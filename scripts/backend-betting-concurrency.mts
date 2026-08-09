import { randomUUID } from "node:crypto";

import {
  bootstrapSql,
  closeDeclarationSql,
  createAnonymousUser,
  createOpenDeclaration,
  declarationLockSql,
  parsePlaceBetResponse,
  placeBetSql,
  readFinalState,
  runPsql,
  spawnPsql,
  userAccountLockSql,
  waitForPgSleepSession,
} from "./backend-betting-concurrency-support.mts";

const lockSleepSeconds = 3;
const readinessTimeoutMs = 2_000;

const ensure = (condition: boolean, message: string): void => {
  if (!condition) {
    throw new Error(message);
  }
};

const runAcrossDeclarationsProbe = async () => {
  const actorId = randomUUID();
  const ownerA = randomUUID();
  const ownerB = randomUUID();
  const declarationA = randomUUID();
  const declarationB = randomUUID();
  await createAnonymousUser(actorId);
  await createAnonymousUser(ownerA);
  await createAnonymousUser(ownerB);
  await runPsql(bootstrapSql(actorId, randomUUID()));
  await createOpenDeclaration({
    declarationId: declarationA,
    ownerId: ownerA,
    ref: `across-a-${actorId}`,
  });
  await createOpenDeclaration({
    declarationId: declarationB,
    ownerId: ownerB,
    ref: `across-b-${actorId}`,
  });
  const lockHolder = spawnPsql(
    userAccountLockSql(actorId, lockSleepSeconds),
    `bet_lock_${actorId}`,
  );
  await waitForPgSleepSession(lockHolder, readinessTimeoutMs, "bet account lock holder");
  const callerA = spawnPsql(
    placeBetSql(actorId, declarationA, "do", 700, randomUUID()),
    `bet_across_a_${actorId}`,
  );
  const callerB = spawnPsql(
    placeBetSql(actorId, declarationB, "no", 700, randomUUID()),
    `bet_across_b_${actorId}`,
  );
  const [lockResult, callerAResult, callerBResult] = await Promise.all([
    lockHolder.completed,
    callerA.completed,
    callerB.completed,
  ]);
  ensure(lockResult.code === 0, `lock holder failed: ${lockResult.stderr}`);
  ensure(callerAResult.code === 0, `caller A failed: ${callerAResult.stderr}`);
  ensure(callerBResult.code === 0, `caller B failed: ${callerBResult.stderr}`);
  const responses = [
    parsePlaceBetResponse(callerAResult.stdout),
    parsePlaceBetResponse(callerBResult.stdout),
  ];
  const codes = responses.map((response) => response.code).sort();
  ensure(
    JSON.stringify(codes) === JSON.stringify(["bet_placed", "insufficient_balance"]),
    `unexpected across-declaration codes: ${codes.join(",")}`,
  );
  const finalA = await readFinalState({ actorId, declarationId: declarationA });
  const finalB = await readFinalState({ actorId, declarationId: declarationB });
  ensure(
    finalA.balance === 500 && finalB.balance === 500,
    `expected balance 500, got ${finalA.balance}/${finalB.balance}`,
  );
  ensure(
    finalA.betCount + finalB.betCount === 1,
    `expected one total bet row, got ${finalA.betCount + finalB.betCount}`,
  );
  ensure(
    finalA.transactionCount === 1 && finalB.transactionCount === 1,
    `expected one place_bet transaction, got ${finalA.transactionCount}/${finalB.transactionCount}`,
  );
  return { actorId, finalA, finalB, responses };
};

const runSameDeclarationProbe = async () => {
  const actorId = randomUUID();
  const ownerId = randomUUID();
  const declarationId = randomUUID();
  await createAnonymousUser(actorId);
  await createAnonymousUser(ownerId);
  await runPsql(bootstrapSql(actorId, randomUUID()));
  await createOpenDeclaration({ declarationId, ownerId, ref: `same-${actorId}` });
  const lockHolder = spawnPsql(
    declarationLockSql(declarationId, lockSleepSeconds),
    `same_decl_lock_${actorId}`,
  );
  await waitForPgSleepSession(lockHolder, readinessTimeoutMs, "same declaration lock holder");
  const callerA = spawnPsql(
    placeBetSql(actorId, declarationId, "do", 700, randomUUID()),
    `same_decl_a_${actorId}`,
  );
  const callerB = spawnPsql(
    placeBetSql(actorId, declarationId, "no", 700, randomUUID()),
    `same_decl_b_${actorId}`,
  );
  const [lockResult, callerAResult, callerBResult] = await Promise.all([
    lockHolder.completed,
    callerA.completed,
    callerB.completed,
  ]);
  ensure(lockResult.code === 0, `same declaration lock failed: ${lockResult.stderr}`);
  ensure(callerAResult.code === 0, `same declaration caller A failed: ${callerAResult.stderr}`);
  ensure(callerBResult.code === 0, `same declaration caller B failed: ${callerBResult.stderr}`);
  const responses = [
    parsePlaceBetResponse(callerAResult.stdout),
    parsePlaceBetResponse(callerBResult.stdout),
  ];
  const codes = responses.map((response) => response.code).sort();
  ensure(
    JSON.stringify(codes) === JSON.stringify(["already_bet", "bet_placed"]),
    `unexpected same-declaration codes: ${codes.join(",")}`,
  );
  const finalState = await readFinalState({ actorId, declarationId });
  ensure(
    finalState.balance === 500,
    `expected same-declaration balance 500, got ${finalState.balance}`,
  );
  ensure(
    finalState.betCount === 1,
    `expected one same-declaration bet row, got ${finalState.betCount}`,
  );
  return { actorId, finalState, responses };
};

const runCloseSeamProbe = async () => {
  const actorId = randomUUID();
  const ownerId = randomUUID();
  const declarationId = randomUUID();
  await createAnonymousUser(actorId);
  await createAnonymousUser(ownerId);
  await runPsql(bootstrapSql(actorId, randomUUID()));
  await createOpenDeclaration({ declarationId, ownerId, ref: `close-${actorId}` });
  const closer = spawnPsql(closeDeclarationSql(declarationId, 1), `close_seam_${actorId}`);
  await waitForPgSleepSession(closer, readinessTimeoutMs, "close seam closer");
  const bettor = await spawnPsql(
    placeBetSql(actorId, declarationId, "do", 300, randomUUID()),
    `close_bettor_${actorId}`,
  ).completed;
  const closerResult = await closer.completed;
  ensure(closerResult.code === 0, `close seam closer failed: ${closerResult.stderr}`);
  ensure(bettor.code === 0, `close seam bettor failed: ${bettor.stderr}`);
  const response = parsePlaceBetResponse(bettor.stdout);
  ensure(
    response.code === "invalid_state",
    `expected invalid_state after close seam, got ${response.code}`,
  );
  const finalState = await readFinalState({ actorId, declarationId });
  ensure(
    finalState.balance === 1200,
    `expected close seam balance 1200, got ${finalState.balance}`,
  );
  ensure(finalState.betCount === 0, `expected no close seam bet rows, got ${finalState.betCount}`);
  ensure(
    finalState.status === "evidence_submitted",
    `expected evidence_submitted, got ${finalState.status}`,
  );
  return { actorId, finalState, response };
};

const args = new Set(process.argv.slice(2));
if (args.has("--same-declaration-race")) {
  console.log(JSON.stringify(await runSameDeclarationProbe(), null, 2));
} else if (args.has("--close-seam")) {
  console.log(JSON.stringify(await runCloseSeamProbe(), null, 2));
} else if (args.has("--probe-mismatch")) {
  const result = await runAcrossDeclarationsProbe();
  ensure(
    result.finalA.balance === 501,
    `probe mismatch expected 501, got ${result.finalA.balance}`,
  );
} else {
  console.log(JSON.stringify(await runAcrossDeclarationsProbe(), null, 2));
}
