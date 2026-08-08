import { describe, expect, it } from "vitest";

import { createAppMarkup } from "./app";

describe("createAppMarkup", () => {
  it("returns one main landmark with one heading and one paragraph", () => {
    const markup = createAppMarkup();

    expect((markup.match(/<main[\s>]/g) ?? []).length).toBe(1);
    expect((markup.match(/<h1[\s>]/g) ?? []).length).toBe(1);
    expect((markup.match(/<p[\s>]/g) ?? []).length).toBe(1);
  });
});
