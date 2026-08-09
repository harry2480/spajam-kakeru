import { z } from "zod";

import { placeBetResponseSchema } from "../src/backend/betting/index.ts";
import {
  runPsql,
  spawnPsql,
  sqlLiteral,
  waitForPgSleepSession,
} from "./backend-bootstrap-concurrency-support.mts";

const finalStateSchema = z.object({
  balance: z.number(),
  betCount: z.number(),
  status: z.string().nullable(),
  transactionCount: z.number(),
});

export const parsePlaceBetResponse = (raw: string) => placeBetResponseSchema.parse(JSON.parse(raw));

export const parseFinalState = (raw: string) => finalStateSchema.parse(JSON.parse(raw));

export const createAnonymousUser = async (userId: string): Promise<void> => {
  await runPsql(`
insert into auth.users (id, aud, role, raw_app_meta_data, raw_user_meta_data, is_anonymous)
values ('${sqlLiteral(userId)}'::uuid, 'authenticated', 'authenticated', '{"provider":"anonymous","providers":["anonymous"]}', '{}', true);
`);
};

export const bootstrapSql = (actorId: string, requestId: string): string => {
  const claims = JSON.stringify({ sub: actorId, role: "authenticated", is_anonymous: true });
  return `begin; set local role authenticated; select public.bootstrap_points('${sqlLiteral(requestId)}')::text from (select set_config('request.jwt.claim.sub', '${sqlLiteral(actorId)}', true), set_config('request.jwt.claims', '${sqlLiteral(claims)}', true)) as claims; commit;`;
};

export const placeBetSql = (
  actorId: string,
  declarationId: string,
  side: "do" | "no",
  amount: number,
  requestId: string,
): string => {
  const claims = JSON.stringify({ sub: actorId, role: "authenticated", is_anonymous: true });
  return `begin; set local role authenticated; select public.place_bet('${sqlLiteral(declarationId)}'::uuid, '${side}', ${amount}, '${sqlLiteral(requestId)}'::uuid)::text from (select set_config('request.jwt.claim.sub', '${sqlLiteral(actorId)}', true), set_config('request.jwt.claims', '${sqlLiteral(claims)}', true)) as claims; commit;`;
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

insert into public.declaration_stats (declaration_id, do_points, no_points, do_count, no_count, version)
values ('${sqlLiteral(input.declarationId)}'::uuid, 100, 100, 0, 0, 1);
  `);
};

export const userAccountSql = (actorId: string): string =>
  `(select id from private.point_accounts where account_kind = 'user' and owner_user_id = '${sqlLiteral(actorId)}'::uuid)`;

export const declarationLockSql = (declarationId: string, sleepSeconds: number): string =>
  `begin; select id from public.declarations where id = '${sqlLiteral(declarationId)}'::uuid for update; select pg_sleep(${sleepSeconds}); rollback;`;

export const userAccountLockSql = (actorId: string, sleepSeconds: number): string =>
  `begin; select id from private.point_accounts where id = ${userAccountSql(actorId)} for update; select pg_sleep(${sleepSeconds}); rollback;`;

export const closeDeclarationSql = (declarationId: string, sleepSeconds: number): string =>
  `begin; select id from public.declarations where id = '${sqlLiteral(declarationId)}'::uuid for update; update public.declarations set status = 'evidence_submitted' where id = '${sqlLiteral(declarationId)}'::uuid; select pg_sleep(${sleepSeconds}); commit;`;

export const readFinalState = async (input: {
  readonly actorId: string;
  readonly declarationId: string;
}): Promise<z.infer<typeof finalStateSchema>> =>
  parseFinalState(
    await runPsql(`
select json_build_object(
  'balance', (select balance from private.point_accounts where id = ${userAccountSql(input.actorId)}),
  'betCount', (select count(*) from public.bets where bettor_id = '${sqlLiteral(input.actorId)}'::uuid and declaration_id = '${sqlLiteral(input.declarationId)}'::uuid),
  'transactionCount', (select count(*) from private.point_transactions where actor_id = '${sqlLiteral(input.actorId)}'::uuid and operation = 'place_bet'),
  'status', (select status::text from public.declarations where id = '${sqlLiteral(input.declarationId)}'::uuid)
)::text;
`),
  );

export { runPsql, spawnPsql, waitForPgSleepSession };
