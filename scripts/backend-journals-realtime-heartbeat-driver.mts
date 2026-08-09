import { randomUUID } from "node:crypto";

type TimeSource = {
  readonly now: () => number;
  readonly sleep: (ms: number) => Promise<void>;
};

export type HeartbeatObservation = {
  readonly rawObservedAtMs: number | null;
  readonly viewerAObservedAtMs: number | null;
  readonly viewerBObservedAtMs: number | null;
};

export type HeartbeatAttemptSeed = {
  readonly attemptId: string;
  readonly index: number;
  readonly startedAtIso: string;
  readonly startedAtMs: number;
};

export type HeartbeatAttemptRecord = {
  readonly attemptId: string;
  readonly declarationId: string;
  readonly journalId: string;
  readonly rawObservedAtMs: number | null;
  readonly startedAtIso: string;
  readonly startedAtMs: number;
  readonly viewerAObservedAtMs: number | null;
  readonly viewerBObservedAtMs: number | null;
};

export type HeartbeatAttemptHandle = {
  readonly attemptId: string;
  readonly declarationId: string;
  readonly journalId: string;
  readonly startedAtIso: string;
  readonly startedAtMs: number;
};

type HeartbeatAttemptDriver = TimeSource & {
  readonly createAttempt: (seed: HeartbeatAttemptSeed) => Promise<HeartbeatAttemptHandle>;
  readonly cleanupAttempt: (attempt: HeartbeatAttemptHandle) => Promise<void>;
  readonly observeAttempt: (attempt: HeartbeatAttemptHandle) => HeartbeatObservation;
  readonly perAttemptWindowMs: number;
  readonly totalDeadlineMs: number;
};

export class RealtimeHeartbeatReadinessTimeoutError extends Error {
  readonly attempts: readonly HeartbeatAttemptRecord[];

  constructor(totalDeadlineMs: number, attempts: readonly HeartbeatAttemptRecord[]) {
    super(
      `timed out waiting for sentinel heartbeat readiness after ${attempts.length} attempts in ${totalDeadlineMs}ms`,
    );
    this.name = "RealtimeHeartbeatReadinessTimeoutError";
    this.attempts = attempts;
  }
}

const sleepStepMs = 25;

const createAttemptSeed = (index: number, now: () => number): HeartbeatAttemptSeed => {
  const startedAtMs = now();
  return {
    attemptId: randomUUID(),
    index,
    startedAtIso: new Date(startedAtMs).toISOString(),
    startedAtMs,
  };
};

const isAttemptReady = (observation: HeartbeatObservation): boolean =>
  observation.rawObservedAtMs !== null &&
  observation.viewerAObservedAtMs !== null &&
  observation.viewerBObservedAtMs !== null;

const toAttemptRecord = (
  attempt: HeartbeatAttemptHandle,
  observation: HeartbeatObservation,
): HeartbeatAttemptRecord => ({
  attemptId: attempt.attemptId,
  declarationId: attempt.declarationId,
  journalId: attempt.journalId,
  rawObservedAtMs: observation.rawObservedAtMs,
  startedAtIso: attempt.startedAtIso,
  startedAtMs: attempt.startedAtMs,
  viewerAObservedAtMs: observation.viewerAObservedAtMs,
  viewerBObservedAtMs: observation.viewerBObservedAtMs,
});

const waitForAttemptObservation = async (
  attempt: HeartbeatAttemptHandle,
  attemptDeadlineMs: number,
  input: Pick<HeartbeatAttemptDriver, "now" | "observeAttempt" | "sleep">,
): Promise<HeartbeatAttemptRecord> => {
  while (input.now() < attemptDeadlineMs) {
    const observation = input.observeAttempt(attempt);
    if (isAttemptReady(observation)) {
      return toAttemptRecord(attempt, observation);
    }
    await input.sleep(sleepStepMs);
  }

  return toAttemptRecord(attempt, input.observeAttempt(attempt));
};

export const runRealtimeHeartbeatAttempts = async (
  input: HeartbeatAttemptDriver,
): Promise<readonly HeartbeatAttemptRecord[]> => {
  const totalDeadlineMs = input.now() + input.totalDeadlineMs;
  const attempts: HeartbeatAttemptRecord[] = [];

  for (let index = 0; input.now() < totalDeadlineMs; index += 1) {
    const seed = createAttemptSeed(index, input.now);
    const attempt = await input.createAttempt(seed);

    try {
      const attemptDeadlineMs = Math.min(
        totalDeadlineMs,
        seed.startedAtMs + input.perAttemptWindowMs,
      );
      const record = await waitForAttemptObservation(attempt, attemptDeadlineMs, input);
      attempts.push(record);
      if (isAttemptReady(record)) {
        return attempts;
      }
    } finally {
      await input.cleanupAttempt(attempt);
    }
  }

  throw new RealtimeHeartbeatReadinessTimeoutError(input.totalDeadlineMs, attempts);
};
