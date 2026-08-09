import { describe, expect, it } from "vitest";

import { calculateOdds, floorItems, reviewDeclaration } from "./app";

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
});

describe("reviewDeclaration", () => {
  it("derives an evidence type from a concrete declaration", () => {
    expect(reviewDeclaration("金曜までに履歴書を出す")).toEqual({
      ok: true,
      proof: "提出先のURL、またはスクリーンショット",
    });
  });

  it("rejects a declaration that cannot be judged from the outside", () => {
    expect(reviewDeclaration("今週はちゃんと頑張る")).toEqual({
      ok: false,
      reason: "「頑張」は、達成したかどうかを外から見分けられません。",
    });
  });
});
