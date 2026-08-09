import { describe, expect, it } from "vitest";
import { calculateOdds, floorItems, toFloorItem } from "./app";
import type { CanbleEntry } from "./session/index.ts";

describe("calculateOdds", () => {
  it("calculates parimutuel odds and doubt ratio", () => {
    expect(calculateOdds(350, 850)).toEqual({
      doOdds: 1200 / 350,
      noOdds: 1200 / 850,
      doubt: 71,
    });
  });
});

describe("floorItems", () => {
  it("keeps enough declarations to test scroll and density", () => {
    expect(floorItems).toHaveLength(5);
  });

  it("gives every mock declaration a stable id to key and bet against", () => {
    expect(new Set(floorItems.map((item) => item.id)).size).toBe(floorItems.length);
  });
});

const NOW = Date.parse("2026-08-09T00:00:00Z");

const entry = (overrides: Partial<CanbleEntry["card"]> = {}): CanbleEntry => ({
  card: {
    id: "11111111-1111-4111-8111-111111111111",
    owner_handle: "@mio",
    body: "今月中に5kmを30分で走る",
    deadline_kind: "this_sunday_2359_jst",
    due_at: new Date(NOW + 2 * 24 * 60 * 60 * 1000).toISOString(),
    proof_requirement: "計測アプリのスクリーンショット",
    status: "open",
    do_points: 820,
    no_points: 490,
    do_count: 12,
    no_count: 19,
    version: 3,
    created_at: new Date(NOW).toISOString(),
    reviewed_at: null,
    published_at: null,
    ...overrides,
  },
  journals: [],
  myBet: null,
});

describe("toFloorItem", () => {
  it("maps a live declaration card onto the floor card shape", () => {
    const item = toFloorItem(entry(), NOW);

    expect(item).toMatchObject({
      id: "11111111-1111-4111-8111-111111111111",
      who: "@mio",
      text: "今月中に5kmを30分で走る",
      left: "残り 2日",
      doPool: 820,
      noPool: 490,
      entries: 31,
      myBet: null,
      betAmount: null,
    });
  });

  it("carries the caller's own bet through so the card locks", () => {
    const item = toFloorItem(
      {
        ...entry(),
        myBet: {
          declaration_id: "11111111-1111-4111-8111-111111111111",
          side: "no",
          amount: 300,
          created_at: new Date(NOW).toISOString(),
        },
      },
      NOW,
    );

    expect(item.myBet).toBe("no");
    expect(item.betAmount).toBe(300);
  });

  it("flattens journals newest-first into the log strings the card renders", () => {
    const item = toFloorItem(
      {
        ...entry(),
        journals: [
          {
            id: "22222222-2222-4222-8222-222222222222",
            declaration_id: "11111111-1111-4111-8111-111111111111",
            owner_handle: "@mio",
            body: "4.2kmを27分。もう少し。",
            created_at: new Date(NOW).toISOString(),
            journal_date_jst: "2026-08-09",
            declaration_status: "open",
            version: 1,
            cheer_count: 2,
            doubt_count: 0,
            free_count: 1,
            trust_count: 0,
            caller_reaction: null,
          },
        ],
      },
      NOW,
    );

    expect(item.logs).toEqual(["4.2kmを27分。もう少し。"]);
  });
});
