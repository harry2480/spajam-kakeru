import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { promisify } from "node:util";

import { z } from "zod";

const execFileAsync = promisify(execFile);
const backendDbContainerKey = "BACKEND_DB_CONTAINER" as const;
const dbContainerName = process.env[backendDbContainerKey] ?? "supabase_db_spajam-kakeru";
const readinessPollMs = 25;
const cleanupTimeoutMs = 1_000;

export const bootstrapResponseSchema = z.object({
  ok: z.boolean(),
  code: z.string(),
  actorId: z.string().uuid().nullable(),
  balance: z.number().nullable(),
  accountId: z.string().uuid().nullable(),
  profileId: z.string().uuid().nullable(),
  requestId: z.string().uuid().nullable(),
  houseBalance: z.number().nullable(),
  grantedPoints: z.number(),
  transactionId: z.string().uuid().nullable(),
});

export const finalStateSchema = z.object({
  balance: z.number(),
  transactionCount: z.number(),
});

type PsqlProcessResult = {
  readonly code: number | null;
  readonly stderr: string;
  readonly stdout: string;
};

type SpawnedPsql = {
  readonly applicationName: string | null;
  readonly completed: Promise<PsqlProcessResult>;
  readonly output: () => { readonly stderr: string; readonly stdout: string };
  kill: (signal?: NodeJS.Signals) => boolean;
};

const psqlArgs = (sql: string): readonly string[] => [
  "exec",
  "-i",
  dbContainerName,
  "psql",
  "-U",
  "postgres",
  "-d",
  "postgres",
  "-X",
  "-qAt",
  "-v",
  "ON_ERROR_STOP=1",
  "-c",
  sql,
];

export const sqlLiteral = (value: string): string => value.replaceAll("'", "''");

export const runPsql = async (sql: string): Promise<string> => {
  const { stdout } = await execFileAsync("docker", [...psqlArgs(sql)], { encoding: "utf8" });
  return stdout.trim();
};

export const parseBootstrapResponse = (raw: string) =>
  bootstrapResponseSchema.parse(JSON.parse(raw));
export const parseFinalState = (raw: string) => finalStateSchema.parse(JSON.parse(raw));

export const parseMalformedPayloadProbe = (): string => {
  try {
    bootstrapResponseSchema.parse({ code: 123, ok: "nope" });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return error.issues
        .map((issue) => `${issue.path.join(".") || "root"}:${issue.message}`)
        .join(" | ");
    }
    throw error;
  }
  throw new Error("malformed payload unexpectedly parsed");
};

export const spawnPsql = (sql: string, applicationName: string | null = null): SpawnedPsql => {
  const child = spawn(
    "docker",
    [
      ...psqlArgs(
        applicationName === null
          ? sql
          : `set application_name = '${sqlLiteral(applicationName)}';\n${sql}`,
      ),
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );
  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stdout.on("data", (chunk: string) => {
    stdout += chunk;
  });
  child.stderr.on("data", (chunk: string) => {
    stderr += chunk;
  });
  return {
    applicationName,
    completed: (async () => {
      const result = await once(child, "close");
      const code = result[0];
      if (typeof code !== "number" && code !== null) {
        throw new Error(`unexpected close payload: ${JSON.stringify(result)}`);
      }
      return { code, stdout: stdout.trim(), stderr: stderr.trim() };
    })(),
    output: () => ({ stdout, stderr }),
    kill: (signal?: NodeJS.Signals) => child.kill(signal),
  };
};

const matchingSessionCount = async (
  applicationName: string,
  requirePgSleep: boolean,
): Promise<number> => {
  const raw = await runPsql(`
select count(*)
  from pg_stat_activity
 where application_name = '${sqlLiteral(applicationName)}'
   ${requirePgSleep ? "and wait_event = 'PgSleep'" : ""};
`);
  return Number.parseInt(raw, 10);
};

const waitForZeroSessions = async (applicationName: string, timeoutMs: number): Promise<void> => {
  const deadline = Date.now() + timeoutMs;
  let remainingSessions = await matchingSessionCount(applicationName, false);
  while (remainingSessions > 0 && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, readinessPollMs));
    remainingSessions = await matchingSessionCount(applicationName, false);
  }
  if (remainingSessions > 0) {
    throw new Error(
      `session cleanup timed out after ${timeoutMs}ms for ${applicationName}; remainingSessions=${remainingSessions}`,
    );
  }
};

const terminateApplicationSessions = async (applicationName: string): Promise<number> => {
  const raw = await runPsql(`
select count(*)
  from (
    select pg_terminate_backend(pid)
      from pg_stat_activity
     where application_name = '${sqlLiteral(applicationName)}'
  ) as terminated;
`);
  return Number.parseInt(raw, 10);
};

const waitForChildClose = async (processHandle: SpawnedPsql): Promise<PsqlProcessResult> => {
  const completed = await Promise.race([
    processHandle.completed,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 500)),
  ]);
  if (completed !== null) {
    return completed;
  }
  processHandle.kill("SIGTERM");
  const afterTerm = await Promise.race([
    processHandle.completed,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 250)),
  ]);
  if (afterTerm !== null) {
    return afterTerm;
  }
  processHandle.kill("SIGKILL");
  return await processHandle.completed;
};

const timeoutCleanup = async (
  processHandle: SpawnedPsql,
  timeoutMs: number,
  label: string,
  marker: string,
): Promise<never> => {
  const applicationName = processHandle.applicationName;
  const terminatedCount =
    applicationName === null ? 0 : await terminateApplicationSessions(applicationName);
  if (applicationName !== null) {
    await waitForZeroSessions(applicationName, cleanupTimeoutMs);
  }
  const completed = await waitForChildClose(processHandle);
  const { stderr, stdout } = processHandle.output();
  throw new Error(
    `${label} timed out after ${timeoutMs}ms waiting for "${marker}"; terminated=${terminatedCount}; exit=${completed.code}; stdout=${stdout.trim()}; stderr=${stderr.trim()}; remainingSessions=0`,
  );
};

export const waitForPgSleepSession = async (
  processHandle: SpawnedPsql,
  timeoutMs: number,
  label: string,
): Promise<void> => {
  const applicationName = processHandle.applicationName;
  if (applicationName === null) {
    throw new Error(`${label} is missing application_name`);
  }
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if ((await matchingSessionCount(applicationName, true)) > 0) {
      return;
    }
    const completed = await Promise.race([
      processHandle.completed,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), readinessPollMs)),
    ]);
    if (completed === null) {
      continue;
    }
    throw new Error(
      `${label} exited before wait_event='PgSleep': code=${completed.code}; stderr=${completed.stderr}`,
    );
  }
  await timeoutCleanup(processHandle, timeoutMs, label, "wait_event='PgSleep'");
};

export const waitForStdoutSubstring = async (
  processHandle: SpawnedPsql,
  expectedSubstring: string,
  timeoutMs: number,
  label: string,
): Promise<void> => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (processHandle.output().stdout.includes(expectedSubstring)) {
      return;
    }
    const completed = await Promise.race([
      processHandle.completed,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), readinessPollMs)),
    ]);
    if (completed === null) {
      continue;
    }
    throw new Error(
      `${label} completed without readiness marker: code=${completed.code}; stdout=${completed.stdout}; stderr=${completed.stderr}`,
    );
  }
  await timeoutCleanup(processHandle, timeoutMs, label, expectedSubstring);
};

export const matchingSessionsNow = async (applicationName: string): Promise<number> => {
  return await matchingSessionCount(applicationName, false);
};
