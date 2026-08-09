import type { RealtimePostgresChangesPayload } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

import { createJournalsRealtimeAdapter } from "./realtime.ts";

type StatusHandler = (status: "CHANNEL_ERROR" | "CLOSED" | "SUBSCRIBED" | "TIMED_OUT") => void;
type PostgresPayload = RealtimePostgresChangesPayload<Record<string, unknown>>;

const baseEntry = {
  id: "99444444-0000-0000-0000-000000000001",
  declaration_id: "99444444-0000-0000-0000-000000000010",
  owner_handle: "user_99444444",
  body: "今日は進捗を共有する",
  created_at: "2026-08-09T00:00:00Z",
  journal_date_jst: "2026-08-09",
  declaration_status: "open",
  version: 1,
  cheer_count: 0,
  doubt_count: 0,
  free_count: 0,
  trust_count: 0,
  caller_reaction: null,
} as const;

describe("createJournalsRealtimeAdapter", () => {
  it("refetches on subscribe and dedupes snapshots by id and version", async () => {
    const statusHandlers: StatusHandler[] = [];
    const journalListeners: Array<(payload: PostgresPayload) => void> = [];
    const reactionListeners: Array<(payload: PostgresPayload) => void> = [];
    const snapshots = [[baseEntry], [baseEntry], [{ ...baseEntry, version: 2, cheer_count: 1 }]];
    const emittedSnapshots: unknown[] = [];
    const statuses: string[] = [];

    const adapter = createJournalsRealtimeAdapter({
      async listByDeclaration() {
        const nextSnapshot = snapshots.shift();
        return {
          data: nextSnapshot ?? [{ ...baseEntry, version: 2, cheer_count: 1 }],
          error: null,
        };
      },
      openChannel() {
        return {
          on(_event, filter, callback) {
            if (filter.table === "journals") {
              journalListeners.push(callback);
            } else {
              reactionListeners.push(callback);
            }
            return this;
          },
          subscribe(callback) {
            statusHandlers.push(callback);
            return this;
          },
          async unsubscribe() {
            return "ok";
          },
        };
      },
      async removeChannel() {
        return "ok";
      },
    });

    const subscription = adapter.subscribeToDeclaration({
      declarationId: "99444444-0000-0000-0000-000000000010",
      onSnapshot(entries) {
        emittedSnapshots.push(entries);
      },
      onStatus(status) {
        statuses.push(status);
      },
    });

    const subscribedHandler = statusHandlers[0];
    if (subscribedHandler === undefined) {
      throw new Error("subscribe callback was not registered");
    }
    subscribedHandler("SUBSCRIBED");
    await subscription.refetch();
    journalListeners[0]?.({
      commit_timestamp: "",
      errors: [],
      eventType: "INSERT",
      new: {},
      old: {},
      schema: "public",
      table: "journals",
    });
    await Promise.resolve();
    reactionListeners[0]?.({
      commit_timestamp: "",
      errors: [],
      eventType: "UPDATE",
      new: { journal_id: baseEntry.id },
      old: {},
      schema: "public",
      table: "journal_reaction_stats",
    });
    await Promise.resolve();

    expect(statuses).toEqual(["SUBSCRIBED"]);
    expect(emittedSnapshots).toHaveLength(2);
    expect(emittedSnapshots[0]).toEqual([baseEntry]);
    expect(emittedSnapshots[1]).toEqual([{ ...baseEntry, version: 2, cheer_count: 1 }]);
  });
});
