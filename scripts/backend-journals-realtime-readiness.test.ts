import { describe, expect, it } from "vitest";

import {
  RealtimeHeartbeatReadinessTimeoutError,
  runRealtimeHeartbeatAttempts,
} from "./backend-journals-realtime-heartbeat-driver.mts";

describe("runRealtimeHeartbeatAttempts", () => {
  it("retries with a new attempt until raw and adapter observations match the same journal id", async () => {
    let nowMs = 1_000;
    const cleanedAttemptIds: string[] = [];
    const startedAttemptIds: string[] = [];

    const attempts = await runRealtimeHeartbeatAttempts({
      async createAttempt(seed) {
        startedAttemptIds.push(seed.attemptId);
        return {
          attemptId: seed.attemptId,
          declarationId: `declaration-${seed.index + 1}`,
          journalId: `journal-${seed.index + 1}`,
          startedAtIso: seed.startedAtIso,
          startedAtMs: seed.startedAtMs,
        };
      },
      async cleanupAttempt(attempt) {
        cleanedAttemptIds.push(attempt.attemptId);
      },
      now: () => nowMs,
      observeAttempt(attempt) {
        if (attempt.journalId === "journal-1") {
          return {
            rawObservedAtMs: null,
            viewerAObservedAtMs: null,
            viewerBObservedAtMs: null,
          };
        }

        if (nowMs < attempt.startedAtMs + 50) {
          return {
            rawObservedAtMs: attempt.startedAtMs + 10,
            viewerAObservedAtMs: null,
            viewerBObservedAtMs: null,
          };
        }

        return {
          rawObservedAtMs: attempt.startedAtMs + 10,
          viewerAObservedAtMs: attempt.startedAtMs + 20,
          viewerBObservedAtMs: attempt.startedAtMs + 30,
        };
      },
      perAttemptWindowMs: 80,
      sleep: async (ms) => {
        nowMs += ms;
      },
      totalDeadlineMs: 300,
    });

    expect(attempts).toHaveLength(2);
    expect(attempts[0]).toMatchObject({ journalId: "journal-1", rawObservedAtMs: null });
    expect(attempts[1]).toMatchObject({
      journalId: "journal-2",
      rawObservedAtMs: 1_110,
      viewerAObservedAtMs: 1_120,
      viewerBObservedAtMs: 1_130,
    });
    expect(startedAttemptIds).toEqual(cleanedAttemptIds);
  });

  it("times out after multiple attempts when adapter callbacks stay disabled", async () => {
    let nowMs = 2_000;

    try {
      await runRealtimeHeartbeatAttempts({
        async createAttempt(seed) {
          return {
            attemptId: seed.attemptId,
            declarationId: `declaration-${seed.index + 1}`,
            journalId: `journal-${seed.index + 1}`,
            startedAtIso: seed.startedAtIso,
            startedAtMs: seed.startedAtMs,
          };
        },
        async cleanupAttempt() {},
        now: () => nowMs,
        observeAttempt(attempt) {
          return {
            rawObservedAtMs: attempt.startedAtMs + 10,
            viewerAObservedAtMs: null,
            viewerBObservedAtMs: attempt.startedAtMs + 30,
          };
        },
        perAttemptWindowMs: 60,
        sleep: async (ms) => {
          nowMs += ms;
        },
        totalDeadlineMs: 220,
      });
      throw new Error("expected readiness timeout");
    } catch (error) {
      expect(error).toBeInstanceOf(RealtimeHeartbeatReadinessTimeoutError);
      if (!(error instanceof RealtimeHeartbeatReadinessTimeoutError)) {
        throw error;
      }

      expect(error.attempts.length).toBeGreaterThan(1);
      expect(error.attempts.every((attempt) => attempt.viewerAObservedAtMs === null)).toBe(true);
      expect(error.message).toContain("timed out waiting for sentinel heartbeat readiness");
    }
  });
});
