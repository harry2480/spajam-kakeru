import { randomUUID } from "node:crypto";

import {
  matchingSessionsNow,
  parseBootstrapResponse,
  parseFinalState,
  parseMalformedPayloadProbe,
  runPsql,
  spawnPsql,
  sqlLiteral,
  waitForPgSleepSession,
  waitForStdoutSubstring,
} from "./backend-bootstrap-concurrency-support.mts";

const lockSleepSeconds = 3;
const readinessTimeoutMs = 2_000;

type ProbeResult = {
  readonly actorId: string;
  readonly finalState: { readonly balance: number; readonly transactionCount: number };
  readonly requestIds: readonly [string, string];
  readonly responses: readonly [
    ReturnType<typeof parseBootstrapResponse>,
    ReturnType<typeof parseBootstrapResponse>,
  ];
};

const bootstrapSql = (actorId: string, requestId: string): string => {
  const claims = JSON.stringify({ sub: actorId, role: "authenticated", is_anonymous: true });
  return `begin; set local role authenticated; select public.bootstrap_points('${sqlLiteral(requestId)}')::text from (select set_config('request.jwt.claim.sub', '${sqlLiteral(actorId)}', true), set_config('request.jwt.claims', '${sqlLiteral(claims)}', true)) as claims; commit;`;
};

const accountSql = (actorId: string): string =>
  `(select id from private.point_accounts where account_kind = 'user' and owner_user_id = '${sqlLiteral(actorId)}'::uuid)`;
const houseSql = `(select id from private.point_accounts where account_kind = 'house_treasury' and account_ref = 'house_treasury')`;

export const runBootstrapConcurrencyProbe = async (): Promise<ProbeResult> => {
  const actorId = randomUUID();
  const requestIds: readonly [string, string] = [randomUUID(), randomUUID()];
  const lockHolderApplicationName = `bootstrap_lock_holder_${actorId}`;
  await runPsql(
    `insert into auth.users (id, aud, role, raw_app_meta_data, raw_user_meta_data, is_anonymous) values ('${sqlLiteral(actorId)}'::uuid, 'authenticated', 'authenticated', '{"provider":"anonymous","providers":["anonymous"]}', '{}', true);`,
  );
  const lockHolder = spawnPsql(
    `begin; with locked_accounts as (select id from private.point_accounts where id in (${houseSql}, ${accountSql(actorId)}) order by id for update) select count(*) from locked_accounts; select pg_sleep(${lockSleepSeconds}); rollback;`,
    lockHolderApplicationName,
  );
  await waitForPgSleepSession(lockHolder, readinessTimeoutMs, "lock holder");
  const callerA = spawnPsql(bootstrapSql(actorId, requestIds[0]), `bootstrap_caller_a_${actorId}`);
  const callerB = spawnPsql(bootstrapSql(actorId, requestIds[1]), `bootstrap_caller_b_${actorId}`);
  const [lockResult, callerAResult, callerBResult] = await Promise.all([
    lockHolder.completed,
    callerA.completed,
    callerB.completed,
  ]);
  if (lockResult.code !== 0) throw new Error(`lock holder failed: ${lockResult.stderr}`);
  if (callerAResult.code !== 0) throw new Error(`caller A failed: ${callerAResult.stderr}`);
  if (callerBResult.code !== 0) throw new Error(`caller B failed: ${callerBResult.stderr}`);
  return {
    actorId,
    requestIds,
    responses: [
      parseBootstrapResponse(callerAResult.stdout),
      parseBootstrapResponse(callerBResult.stdout),
    ],
    finalState: parseFinalState(
      await runPsql(
        `select json_build_object('balance', (select balance from private.point_accounts where id = ${accountSql(actorId)}), 'transactionCount', (select count(*) from private.point_transactions where actor_id = '${sqlLiteral(actorId)}'::uuid and operation = 'bootstrap_points'))::text;`,
      ),
    ),
  };
};

export const runTimeoutProbe = async (): Promise<{
  readonly message: string;
  readonly remainingSessions: number;
}> => {
  const applicationName = `timeout_probe_${randomUUID()}`;
  const sleeper = spawnPsql("select pg_sleep(10);", applicationName);
  try {
    await waitForStdoutSubstring(sleeper, "never-appears", 100, "timeout probe");
  } catch (error) {
    if (error instanceof Error) {
      return {
        message: error.message,
        remainingSessions: await matchingSessionsNow(applicationName),
      };
    }
    throw error;
  }
  throw new Error("timeout probe unexpectedly succeeded");
};

export const runReadinessTimeoutProbe = async (): Promise<{
  readonly message: string;
  readonly remainingSessions: number;
}> => {
  const applicationName = `readiness_probe_${randomUUID()}`;
  const runner = spawnPsql("select count(*) from generate_series(1, 1000000000);", applicationName);
  try {
    await waitForPgSleepSession(runner, 100, "readiness timeout probe");
  } catch (error) {
    if (error instanceof Error) {
      return {
        message: error.message,
        remainingSessions: await matchingSessionsNow(applicationName),
      };
    }
    throw error;
  }
  throw new Error("readiness timeout probe unexpectedly succeeded");
};

const assertSingleGrant = (result: ProbeResult): void => {
  const codes = result.responses.map((response) => response.code);
  if (
    codes.filter((code) => code === "bootstrapped").length !== 1 ||
    codes.filter((code) => code === "already_bootstrapped").length !== 1
  )
    throw new Error(
      `expected one bootstrapped and one already_bootstrapped, got ${codes.join(",")}`,
    );
  if (result.finalState.balance !== 1200)
    throw new Error(`expected final balance 1200, got ${result.finalState.balance}`);
  if (result.finalState.transactionCount !== 1)
    throw new Error(
      `expected one bootstrap transaction, got ${result.finalState.transactionCount}`,
    );
};

const args = new Set(process.argv.slice(2));
if (args.has("--probe-timeout")) {
  console.log(JSON.stringify(await runTimeoutProbe(), null, 2));
} else if (args.has("--probe-readiness-timeout")) {
  console.log(JSON.stringify(await runReadinessTimeoutProbe(), null, 2));
} else if (args.has("--probe-malformed-payload")) {
  console.log(JSON.stringify({ message: parseMalformedPayloadProbe() }, null, 2));
} else {
  const result = await runBootstrapConcurrencyProbe();
  console.log(JSON.stringify(result, null, 2));
  assertSingleGrant(result);
}
