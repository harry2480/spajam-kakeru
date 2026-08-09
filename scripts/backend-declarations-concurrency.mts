import { randomUUID } from "node:crypto";

import { z } from "zod";

import { runPsql, spawnPsql, sqlLiteral } from "./backend-bootstrap-concurrency-support.mts";

const lockSleepSeconds = 4;
const waitPollMs = 50;
const waitTimeoutMs = 2_000;

type PublishResponse = {
  readonly code: string;
  readonly declarationId: string | null;
  readonly status: string | null;
};

type ConcurrencyProbe = {
  readonly lockObservation: {
    readonly blockedSessions: number;
    readonly lockHolderSessions: number;
    readonly waitingLocks: number;
  };
  readonly finalState: {
    readonly houseBalance: number;
    readonly openCount: number;
    readonly pendingCount: number;
    readonly seedTransactionCount: number;
  };
  readonly responses: readonly [PublishResponse, PublishResponse];
};

const lockObservationSchema = z.object({
  blockedSessions: z.number(),
  lockHolderSessions: z.number(),
  waitingLocks: z.number(),
});

type ParsedConcurrencyState = {
  readonly houseBalance?: unknown;
  readonly openCount?: unknown;
  readonly pendingCount?: unknown;
  readonly seedTransactionCount?: unknown;
};

type ParsedPublishResponse = {
  readonly code?: unknown;
  readonly declarationId?: unknown;
  readonly status?: unknown;
};

const parseConcurrencyState = (raw: string): ConcurrencyProbe["finalState"] => {
  const parsed = JSON.parse(raw) as ParsedConcurrencyState;
  return {
    houseBalance: typeof parsed.houseBalance === "number" ? parsed.houseBalance : -1,
    openCount: typeof parsed.openCount === "number" ? parsed.openCount : -1,
    pendingCount: typeof parsed.pendingCount === "number" ? parsed.pendingCount : -1,
    seedTransactionCount:
      typeof parsed.seedTransactionCount === "number" ? parsed.seedTransactionCount : -1,
  };
};

const publishSql = (actorId: string, declarationId: string, requestId: string): string => {
  const claims = JSON.stringify({ sub: actorId, role: "authenticated", is_anonymous: true });
  return `begin; set local role authenticated; select public.publish_declaration('${sqlLiteral(declarationId)}'::uuid, '${sqlLiteral(requestId)}'::uuid)::text from (select set_config('request.jwt.claim.sub', '${sqlLiteral(actorId)}', true), set_config('request.jwt.claims', '${sqlLiteral(claims)}', true)) as claims; commit;`;
};

const parsePublishResponse = (raw: string): PublishResponse => {
  const parsed = JSON.parse(raw) as ParsedPublishResponse;
  return {
    code: typeof parsed.code === "string" ? parsed.code : "unknown",
    declarationId: typeof parsed.declarationId === "string" ? parsed.declarationId : null,
    status: typeof parsed.status === "string" ? parsed.status : null,
  };
};

const readLockObservation = async (input: {
  readonly callerA: string;
  readonly callerB: string;
  readonly lockHolder: string;
}): Promise<ConcurrencyProbe["lockObservation"]> => {
  const raw = await runPsql(`
select json_build_object(
  'blockedSessions', (
    select count(*)
      from pg_stat_activity
     where application_name in ('${sqlLiteral(input.callerA)}', '${sqlLiteral(input.callerB)}')
       and wait_event_type = 'Lock'
  ),
  'lockHolderSessions', (
    select count(*)
      from pg_stat_activity
     where application_name = '${sqlLiteral(input.lockHolder)}'
       and wait_event = 'PgSleep'
  ),
  'waitingLocks', (
    select count(*)
      from pg_locks as locks
      join pg_stat_activity as activity
        on activity.pid = locks.pid
     where activity.application_name in ('${sqlLiteral(input.callerA)}', '${sqlLiteral(input.callerB)}')
       and locks.granted = false
  )
)::text;
`);
  return lockObservationSchema.parse(JSON.parse(raw));
};

const waitForBlockedCallers = async (input: {
  readonly callerA: string;
  readonly callerB: string;
  readonly lockHolder: string;
}): Promise<ConcurrencyProbe["lockObservation"]> => {
  const deadline = Date.now() + waitTimeoutMs;
  while (Date.now() < deadline) {
    const observation = await readLockObservation(input);
    if (
      observation.blockedSessions === 2 &&
      observation.lockHolderSessions === 1 &&
      observation.waitingLocks >= 2
    ) {
      return observation;
    }
    await new Promise((resolve) => setTimeout(resolve, waitPollMs));
  }
  throw new Error("publish callers did not both enter lock wait before timeout");
};

export const runDeclarationsConcurrencyProbe = async (): Promise<ConcurrencyProbe> => {
  const actorA = randomUUID();
  const actorB = randomUUID();
  const declarationA = randomUUID();
  const declarationB = randomUUID();
  const lockHolderName = `publish_lock_holder_${actorA}`;
  const callerAName = `publish_a_${actorA}`;
  const callerBName = `publish_b_${actorB}`;
  const requestA = randomUUID();
  const requestB = randomUUID();
  await runPsql(`
insert into auth.users (id, aud, role, raw_app_meta_data, raw_user_meta_data, is_anonymous)
values
  ('${sqlLiteral(actorA)}'::uuid, 'authenticated', 'authenticated', '{"provider":"anonymous","providers":["anonymous"]}', '{}', true),
  ('${sqlLiteral(actorB)}'::uuid, 'authenticated', 'authenticated', '{"provider":"anonymous","providers":["anonymous"]}', '{}', true);
select public.bootstrap_points('${sqlLiteral(randomUUID())}'::uuid) from (select set_config('request.jwt.claim.sub', '${sqlLiteral(actorA)}', true), set_config('request.jwt.claims', '{"sub":"${sqlLiteral(actorA)}","role":"authenticated","is_anonymous":true}', true)) as a;
select public.bootstrap_points('${sqlLiteral(randomUUID())}'::uuid) from (select set_config('request.jwt.claim.sub', '${sqlLiteral(actorB)}', true), set_config('request.jwt.claims', '{"sub":"${sqlLiteral(actorB)}","role":"authenticated","is_anonymous":true}', true)) as b;
select set_config('private.allow_balance_update', 'on', true);
update private.point_accounts set balance = 200, updated_at = statement_timestamp() where account_kind = 'house_treasury' and account_ref = 'house_treasury';
select set_config('private.allow_balance_update', 'off', true);
with do_a as (insert into private.point_accounts (account_kind, account_ref, balance) values ('declaration_escrow', 'declaration:${sqlLiteral(declarationA)}:do', 0) returning id),
no_a as (insert into private.point_accounts (account_kind, account_ref, balance) values ('declaration_escrow', 'declaration:${sqlLiteral(declarationA)}:no', 0) returning id),
do_b as (insert into private.point_accounts (account_kind, account_ref, balance) values ('declaration_escrow', 'declaration:${sqlLiteral(declarationB)}:do', 0) returning id),
no_b as (insert into private.point_accounts (account_kind, account_ref, balance) values ('declaration_escrow', 'declaration:${sqlLiteral(declarationB)}:no', 0) returning id)
insert into public.declarations (id, owner_id, body, deadline_kind, due_at, proof_requirement, status, review_reason_code, review_summary, reviewed_at, do_account_id, no_account_id)
select '${sqlLiteral(declarationA)}'::uuid, '${sqlLiteral(actorA)}'::uuid, '今週中にジムへ行く', 'this_sunday_2359_jst'::public.declaration_deadline_kind, statement_timestamp() + interval '1 day', 'photo_or_document', 'approved'::public.declaration_state, 'verifiable', 'concurrency A', statement_timestamp(), do_a.id, no_a.id from do_a, no_a
union all
select '${sqlLiteral(declarationB)}'::uuid, '${sqlLiteral(actorB)}'::uuid, '金曜までに履歴書を出す', 'this_sunday_2359_jst'::public.declaration_deadline_kind, statement_timestamp() + interval '1 day', 'photo_or_document', 'approved'::public.declaration_state, 'verifiable', 'concurrency B', statement_timestamp(), do_b.id, no_b.id from do_b, no_b;
`);
  const lockHolder = spawnPsql(
    `begin; select id from private.point_accounts where account_kind = 'house_treasury' and account_ref = 'house_treasury' for update; select pg_sleep(${lockSleepSeconds}); rollback;`,
    lockHolderName,
  );
  await new Promise((resolve) => setTimeout(resolve, 150));
  const callerA = spawnPsql(publishSql(actorA, declarationA, requestA), callerAName);
  const callerB = spawnPsql(publishSql(actorB, declarationB, requestB), callerBName);
  const lockObservation = await waitForBlockedCallers({
    callerA: callerAName,
    callerB: callerBName,
    lockHolder: lockHolderName,
  });
  const [lockHolderResult, resultA, resultB] = await Promise.all([
    lockHolder.completed,
    callerA.completed,
    callerB.completed,
  ]);
  if (lockHolderResult.code !== 0)
    throw new Error(`lock holder failed: ${lockHolderResult.stderr}`);
  if (resultA.code !== 0) throw new Error(`caller A failed: ${resultA.stderr}`);
  if (resultB.code !== 0) throw new Error(`caller B failed: ${resultB.stderr}`);
  return {
    lockObservation,
    responses: [parsePublishResponse(resultA.stdout), parsePublishResponse(resultB.stdout)],
    finalState: parseConcurrencyState(
      await runPsql(
        `select json_build_object('houseBalance', (select balance from private.point_accounts where account_kind = 'house_treasury' and account_ref = 'house_treasury'), 'openCount', (select count(*) from public.declarations where status = 'open' and id in ('${sqlLiteral(declarationA)}'::uuid, '${sqlLiteral(declarationB)}'::uuid)), 'pendingCount', (select count(*) from public.declarations where status = 'approved' and id in ('${sqlLiteral(declarationA)}'::uuid, '${sqlLiteral(declarationB)}'::uuid)), 'seedTransactionCount', (select count(*) from private.point_transactions where operation = 'publish_declaration_seed' and request_id in ('${sqlLiteral(requestA)}'::uuid, '${sqlLiteral(requestB)}'::uuid)))::text;`,
      ),
    ),
  };
};

const assertNearExhaustionOutcome = (probe: ConcurrencyProbe): void => {
  if (probe.lockObservation.blockedSessions !== 2)
    throw new Error(`expected two blocked sessions, got ${probe.lockObservation.blockedSessions}`);
  if (probe.lockObservation.waitingLocks < 2)
    throw new Error(
      `expected at least two waiting locks, got ${probe.lockObservation.waitingLocks}`,
    );
  const codes = probe.responses.map((response) => response.code);
  if (
    codes.filter((code) => code === "published").length !== 1 ||
    codes.filter((code) => code === "treasury_exhausted").length !== 1
  ) {
    throw new Error(`expected one published and one treasury_exhausted, got ${codes.join(",")}`);
  }
  if (probe.finalState.houseBalance !== 0)
    throw new Error(`expected house balance 0, got ${probe.finalState.houseBalance}`);
  if (probe.finalState.openCount !== 1)
    throw new Error(`expected one open declaration, got ${probe.finalState.openCount}`);
  if (probe.finalState.pendingCount !== 1)
    throw new Error(
      `expected one remaining approved declaration, got ${probe.finalState.pendingCount}`,
    );
  if (probe.finalState.seedTransactionCount !== 1)
    throw new Error(`expected one seed transaction, got ${probe.finalState.seedTransactionCount}`);
};

const result = await runDeclarationsConcurrencyProbe();
console.log(JSON.stringify(result, null, 2));
assertNearExhaustionOutcome(result);
