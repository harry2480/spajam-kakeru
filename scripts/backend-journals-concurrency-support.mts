import { z } from "zod";

import {
  runPsql,
  spawnPsql,
  sqlLiteral,
  waitForPgSleepSession,
} from "./backend-bootstrap-concurrency-support.mts";

const journalResponseSchema = z.object({
  code: z.string(),
  journalId: z.string().uuid().nullable().optional(),
});

const reactionResponseSchema = z.object({
  code: z.enum(["reaction_removed", "reaction_replaced", "reaction_set"]),
  journalId: z.string().uuid(),
});

const journalFinalStateSchema = z.object({
  callerReaction: z.enum(["cheer", "doubt", "free", "trust"]).nullable(),
  journalCount: z.number(),
  reactionRows: z.number(),
  totalReactionCount: z.number(),
  trustCount: z.number(),
  version: z.number(),
});

const lockObservationSchema = z.object({
  blockedSessions: z.number(),
  lockHolderSessions: z.number(),
  waitingLocks: z.number(),
});

export const createAnonymousUser = async (userId: string): Promise<void> => {
  await runPsql(`
insert into auth.users (id, aud, role, raw_app_meta_data, raw_user_meta_data, is_anonymous)
values ('${sqlLiteral(userId)}'::uuid, 'authenticated', 'authenticated', '{"provider":"anonymous","providers":["anonymous"]}', '{}', true);
`);
};

export const bootstrapSql = (actorId: string, requestId: string): string => {
  const claims = JSON.stringify({ sub: actorId, role: "authenticated", is_anonymous: true });
  return `begin; set local role authenticated; select public.bootstrap_points('${sqlLiteral(requestId)}'::uuid)::text from (select set_config('request.jwt.claim.sub', '${sqlLiteral(actorId)}', true), set_config('request.jwt.claims', '${sqlLiteral(claims)}', true)) as claims; commit;`;
};

export const createOpenDeclaration = async (input: {
  readonly declarationId: string;
  readonly ownerId: string;
  readonly ref: string;
}): Promise<void> => {
  await runPsql(`
with do_account as (
  insert into private.point_accounts (account_kind, account_ref, balance)
  values ('declaration_escrow', 'declaration:${sqlLiteral(input.ref)}:do', 100)
  returning id
), no_account as (
  insert into private.point_accounts (account_kind, account_ref, balance)
  values ('declaration_escrow', 'declaration:${sqlLiteral(input.ref)}:no', 100)
  returning id
)
insert into public.declarations (
  id, owner_id, body, deadline_kind, due_at, proof_requirement, status,
  review_reason_code, review_summary, reviewed_at, published_at, do_account_id, no_account_id
)
select
  '${sqlLiteral(input.declarationId)}'::uuid,
  '${sqlLiteral(input.ownerId)}'::uuid,
  'fixture ${sqlLiteral(input.ref)}',
  'in_3_days'::public.declaration_deadline_kind,
  statement_timestamp() + interval '1 day',
  'photo_or_document',
  'open'::public.declaration_state,
  'verifiable',
  'fixture open declaration',
  statement_timestamp() - interval '2 minute',
  statement_timestamp() - interval '1 minute',
  do_account.id,
  no_account.id
from do_account, no_account;
`);
};

export const postJournalSql = (
  actorId: string,
  declarationId: string,
  body: string,
  requestId: string,
): string => {
  const claims = JSON.stringify({ sub: actorId, role: "authenticated", is_anonymous: true });
  return `begin; set local role authenticated; select public.post_journal('${sqlLiteral(declarationId)}'::uuid, '${sqlLiteral(body)}', '${sqlLiteral(requestId)}'::uuid)::text from (select set_config('request.jwt.claim.sub', '${sqlLiteral(actorId)}', true), set_config('request.jwt.claims', '${sqlLiteral(claims)}', true)) as claims; commit;`;
};

export const reactJournalSql = (
  actorId: string,
  journalId: string,
  reaction: "cheer" | "doubt" | "free" | "trust",
  requestId: string,
): string => {
  const claims = JSON.stringify({ sub: actorId, role: "authenticated", is_anonymous: true });
  return `begin; set local role authenticated; select public.react_to_journal('${sqlLiteral(journalId)}'::uuid, '${reaction}', '${sqlLiteral(requestId)}'::uuid)::text from (select set_config('request.jwt.claim.sub', '${sqlLiteral(actorId)}', true), set_config('request.jwt.claims', '${sqlLiteral(claims)}', true)) as claims; commit;`;
};

export const declarationLockSql = (declarationId: string, sleepSeconds: number): string =>
  `begin; select id from public.declarations where id = '${sqlLiteral(declarationId)}'::uuid for update; select pg_sleep(${sleepSeconds}); rollback;`;

export const reactionStatsLockSql = (journalId: string, sleepSeconds: number): string =>
  `begin; select journal_id from public.journal_reaction_stats where journal_id = '${sqlLiteral(journalId)}'::uuid for update; select pg_sleep(${sleepSeconds}); rollback;`;

export const parseJournalResponse = (raw: string) => journalResponseSchema.parse(JSON.parse(raw));

export const parseReactionResponse = (raw: string) => reactionResponseSchema.parse(JSON.parse(raw));

export const readLockObservation = async (input: {
  readonly callerA: string;
  readonly callerB: string;
  readonly lockHolder: string;
}): Promise<z.infer<typeof lockObservationSchema>> =>
  lockObservationSchema.parse(
    JSON.parse(
      await runPsql(`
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
`),
    ),
  );

export const waitForBlockedCallers = async (input: {
  readonly callerA: string;
  readonly callerB: string;
  readonly lockHolder: string;
  readonly timeoutMs: number;
}): Promise<z.infer<typeof lockObservationSchema>> => {
  const deadline = Date.now() + input.timeoutMs;
  while (Date.now() < deadline) {
    const observation = await readLockObservation(input);
    if (
      observation.blockedSessions === 2 &&
      observation.lockHolderSessions === 1 &&
      observation.waitingLocks >= 2
    ) {
      return observation;
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error("journal callers did not both enter lock wait before timeout");
};

export const readJournalFinalState = async (input: {
  readonly declarationId: string;
  readonly journalId: string;
  readonly reactorId: string;
}): Promise<z.infer<typeof journalFinalStateSchema>> =>
  journalFinalStateSchema.parse(
    JSON.parse(
      await runPsql(`
select json_build_object(
  'callerReaction', (select reaction::text from public.journal_reactions where journal_id = '${sqlLiteral(input.journalId)}'::uuid and reactor_id = '${sqlLiteral(input.reactorId)}'::uuid),
  'journalCount', (select count(*) from public.journals where declaration_id = '${sqlLiteral(input.declarationId)}'::uuid),
  'reactionRows', (select count(*) from public.journal_reactions where journal_id = '${sqlLiteral(input.journalId)}'::uuid and reactor_id = '${sqlLiteral(input.reactorId)}'::uuid),
  'totalReactionCount', (select cheer_count + doubt_count + free_count + trust_count from public.journal_reaction_stats where journal_id = '${sqlLiteral(input.journalId)}'::uuid),
  'trustCount', (select trust_count from public.journal_reaction_stats where journal_id = '${sqlLiteral(input.journalId)}'::uuid),
  'version', (select version from public.journal_reaction_stats where journal_id = '${sqlLiteral(input.journalId)}'::uuid)
)::text;
`),
    ),
  );

export { runPsql, spawnPsql, waitForPgSleepSession };
