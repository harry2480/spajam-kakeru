import { describe, expect, it } from "vitest";

import { createDeclarationsAdapter } from "./index.ts";

describe("createDeclarationsAdapter", () => {
  it("maps malformed review payloads to a typed parser error", async () => {
    const adapter = createDeclarationsAdapter({
      cards: {
        async listFloor() {
          throw new Error("listFloor is not part of this test");
        },
        async getById() {
          throw new Error("getById is not part of this test");
        },
      },
      mutations: {
        async publish() {
          throw new Error("publish is not part of this test");
        },
        async review() {
          return {
            data: {
              ok: true,
              code: "approved",
            },
            error: null,
          };
        },
      },
    });

    const result = await adapter.reviewDeclaration({
      body: "今週中にジムへ行く",
      deadlineKind: "this_sunday_2359_jst",
      requestId: "94000000-0000-0000-0000-000000000001",
    });

    expect(result).toEqual({
      ok: false,
      error: {
        functionName: "review_declaration",
        kind: "payload_invalid",
      },
    });
  });

  it("surfaces stable declaration lifecycle codes without losing function context", async () => {
    const adapter = createDeclarationsAdapter({
      cards: {
        async listFloor() {
          throw new Error("listFloor is not part of this test");
        },
        async getById() {
          return {
            data: null,
            error: null,
          };
        },
      },
      mutations: {
        async publish() {
          return {
            data: {
              ok: false,
              code: "invalid_state",
              declarationId: "94444444-0000-0000-0000-000000000001",
              status: "open",
              doPoints: null,
              noPoints: null,
            },
            error: null,
          };
        },
        async review() {
          return {
            data: {
              ok: false,
              code: "duplicate_active_declaration",
              declarationId: null,
              actorId: "94444444-0000-0000-0000-0000000000a1",
              body: "今週中にジムへ行く",
              deadlineKind: "this_sunday_2359_jst",
              dueAt: "2026-08-16T14:59:00+09:00",
              status: null,
              review: null,
            },
            error: null,
          };
        },
      },
    });

    const reviewResult = await adapter.reviewDeclaration({
      body: "今週中にジムへ行く",
      deadlineKind: "this_sunday_2359_jst",
      requestId: "94000000-0000-0000-0000-000000000002",
    });
    const publishResult = await adapter.publishDeclaration({
      declarationId: "94444444-0000-0000-0000-000000000001",
      requestId: "94000000-0000-0000-0000-000000000003",
    });
    const cardResult = await adapter.getDeclarationCard({
      declarationId: "94444444-0000-0000-0000-000000000004",
    });

    expect(reviewResult).toEqual({
      ok: false,
      error: {
        functionName: "review_declaration",
        kind: "stable_code",
        stableCode: "duplicate_active_declaration",
      },
    });
    expect(publishResult).toEqual({
      ok: false,
      error: {
        functionName: "publish_declaration",
        kind: "stable_code",
        stableCode: "invalid_state",
      },
    });
    expect(cardResult).toEqual({
      ok: false,
      error: {
        declarationId: "94444444-0000-0000-0000-000000000004",
        functionName: "get_declaration_card",
        kind: "stable_code",
        stableCode: "not_found",
      },
    });
  });
});
