import { describe, expect, it } from "vitest";

import { calculateOdds, floorItems } from "./app";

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
