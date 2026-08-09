import { randomUUID } from "node:crypto";

import {
  bootstrapSql,
  createAnonymousUser,
  createOpenDeclaration,
  declarationLockSql,
  parseJournalResponse,
  parseReactionResponse,
  postJournalSql,
  reactionStatsLockSql,
  reactJournalSql,
  readJournalFinalState,
  runPsql,
  spawnPsql,
  waitForBlockedCallers,
  waitForPgSleepSession,
} from "./backend-journals-concurrency-support.mts";

const ensure = (condition: boolean, message: string): void => {
  if (!condition) throw new Error(message);
};

const lockSleepSeconds = 3;
const readinessTimeoutMs = 2_000;

const runPostRaceProbe = async () => {
  const ownerId = randomUUID();
  const declarationId = randomUUID();
  await createAnonymousUser(ownerId);
  await runPsql(bootstrapSql(ownerId, randomUUID()));
  await createOpenDeclaration({ declarationId, ownerId, ref: `journal-post-${ownerId}` });
  const lockHolder = spawnPsql(
    declarationLockSql(declarationId, lockSleepSeconds),
    `journal_post_lock_${ownerId}`,
  );
  await waitForPgSleepSession(lockHolder, readinessTimeoutMs, "journal post lock holder");
  const callerA = spawnPsql(
    postJournalSql(ownerId, declarationId, "今日は進捗を共有する", randomUUID()),
    `journal_post_a_${ownerId}`,
  );
  const callerAName = `journal_post_a_${ownerId}`;
  const callerB = spawnPsql(
    postJournalSql(ownerId, declarationId, "今日は進捗を共有する", randomUUID()),
    `journal_post_b_${ownerId}`,
  );
  const callerBName = `journal_post_b_${ownerId}`;
  const lockHolderName = `journal_post_lock_${ownerId}`;
  const lockObservation = await waitForBlockedCallers({
    callerA: callerAName,
    callerB: callerBName,
    lockHolder: lockHolderName,
    timeoutMs: readinessTimeoutMs,
  });
  const [lockResult, resultA, resultB] = await Promise.all([
    lockHolder.completed,
    callerA.completed,
    callerB.completed,
  ]);
  ensure(lockResult.code === 0, `post race lock failed: ${lockResult.stderr}`);
  ensure(resultA.code === 0, `post race caller A failed: ${resultA.stderr}`);
  ensure(resultB.code === 0, `post race caller B failed: ${resultB.stderr}`);
  const responses = [parseJournalResponse(resultA.stdout), parseJournalResponse(resultB.stdout)];
  const codes = responses.map((response) => response.code).sort();
  ensure(
    JSON.stringify(codes) === JSON.stringify(["journal_already_exists_for_day", "journal_posted"]),
    `unexpected post race codes: ${codes.join(",")}`,
  );
  const journalId = responses.find((response) => response.journalId !== null)?.journalId;
  if (journalId === undefined || journalId === null) {
    throw new Error("post race did not create a journal id");
  }
  const finalState = await readJournalFinalState({ declarationId, journalId, reactorId: ownerId });
  ensure(finalState.journalCount === 1, `expected one journal row, got ${finalState.journalCount}`);
  return { codes, finalState, journalId, lockObservation };
};

const runReactionRaceProbe = async () => {
  const ownerId = randomUUID();
  const reactorId = randomUUID();
  const declarationId = randomUUID();
  await createAnonymousUser(ownerId);
  await createAnonymousUser(reactorId);
  await runPsql(bootstrapSql(reactorId, randomUUID()));
  await createOpenDeclaration({ declarationId, ownerId, ref: `journal-reaction-${ownerId}` });
  const createdJournal = parseJournalResponse(
    await runPsql(postJournalSql(ownerId, declarationId, "今日は進捗を共有する", randomUUID())),
  );
  if (createdJournal.journalId === null || createdJournal.journalId === undefined) {
    throw new Error("failed to create journal fixture for reaction race");
  }
  const createdJournalId = createdJournal.journalId;
  const lockHolder = spawnPsql(
    reactionStatsLockSql(createdJournalId, lockSleepSeconds),
    `journal_reaction_lock_${reactorId}`,
  );
  await waitForPgSleepSession(lockHolder, readinessTimeoutMs, "journal reaction lock holder");
  const callerA = spawnPsql(
    reactJournalSql(reactorId, createdJournalId, "cheer", randomUUID()),
    `journal_reaction_a_${reactorId}`,
  );
  const callerAName = `journal_reaction_a_${reactorId}`;
  const callerB = spawnPsql(
    reactJournalSql(reactorId, createdJournalId, "trust", randomUUID()),
    `journal_reaction_b_${reactorId}`,
  );
  const callerBName = `journal_reaction_b_${reactorId}`;
  const lockHolderName = `journal_reaction_lock_${reactorId}`;
  const lockObservation = await waitForBlockedCallers({
    callerA: callerAName,
    callerB: callerBName,
    lockHolder: lockHolderName,
    timeoutMs: readinessTimeoutMs,
  });
  const [lockResult, resultA, resultB] = await Promise.all([
    lockHolder.completed,
    callerA.completed,
    callerB.completed,
  ]);
  ensure(lockResult.code === 0, `reaction race lock failed: ${lockResult.stderr}`);
  ensure(resultA.code === 0, `reaction race caller A failed: ${resultA.stderr}`);
  ensure(resultB.code === 0, `reaction race caller B failed: ${resultB.stderr}`);
  const codes = [parseReactionResponse(resultA.stdout), parseReactionResponse(resultB.stdout)]
    .map((response) => response.code)
    .sort();
  ensure(
    JSON.stringify(codes) === JSON.stringify(["reaction_replaced", "reaction_set"]),
    `unexpected reaction race codes: ${codes.join(",")}`,
  );
  const finalState = await readJournalFinalState({
    declarationId,
    journalId: createdJournalId,
    reactorId,
  });
  ensure(
    finalState.reactionRows === 1,
    `expected one reaction row, got ${finalState.reactionRows}`,
  );
  ensure(
    finalState.totalReactionCount === 1,
    `expected total reaction count 1, got ${finalState.totalReactionCount}`,
  );
  ensure(
    finalState.callerReaction === "cheer" || finalState.callerReaction === "trust",
    `expected final caller reaction cheer/trust, got ${finalState.callerReaction}`,
  );
  ensure(finalState.version === 3, `expected final version 3, got ${finalState.version}`);
  return { codes, finalState, journalId: createdJournalId, lockObservation };
};

const result = {
  postRace: await runPostRaceProbe(),
  reactionRace: await runReactionRaceProbe(),
};

if (process.argv.includes("--probe-mismatch")) {
  ensure(result.postRace.finalState.journalCount === 2, "probe mismatch expected journalCount 2");
}

console.log(JSON.stringify(result, null, 2));
