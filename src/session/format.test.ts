import { describe, expect, it } from "vitest";

import { formatRemaining, formatRemainingLong } from "./format.ts";

const NOW = Date.parse("2026-08-09T00:00:00Z");
const at = (offsetMs: number) => new Date(NOW + offsetMs).toISOString();

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

describe("formatRemaining", () => {
  it("rounds down to whole days once at least a day remains", () => {
    expect(formatRemaining(at(2 * DAY + 14 * HOUR), NOW)).toBe("残り 2日");
  });

  it("falls back to hours below one day", () => {
    expect(formatRemaining(at(18 * HOUR), NOW)).toBe("残り 18時間");
  });

  it("falls back to minutes below one hour, never showing zero", () => {
    expect(formatRemaining(at(30 * 1000), NOW)).toBe("残り 1分");
  });

  it("marks the 24h grace window separately from a closed declaration", () => {
    expect(formatRemaining(at(-1 * HOUR), NOW)).toBe("締切超過・猶予中");
    expect(formatRemaining(at(-2 * DAY), NOW)).toBe("締切済み");
  });

  it("degrades to a placeholder for an unparsable timestamp", () => {
    expect(formatRemaining("not-a-date", NOW)).toBe("残り —");
  });
});

describe("formatRemainingLong", () => {
  it("splits days and hours for the odds board", () => {
    expect(formatRemainingLong(at(2 * DAY + 14 * HOUR), NOW)).toBe("2日 14時間");
  });

  it("drops the day segment when under a day", () => {
    expect(formatRemainingLong(at(5 * HOUR), NOW)).toBe("5時間");
  });
});
