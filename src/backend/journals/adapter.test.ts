import { describe, expect, it } from "vitest";

import { createJournalsAdapter } from "./index.ts";

describe("createJournalsAdapter", () => {
  it("maps malformed journal list payloads to a typed parser error", async () => {
    const adapter = createJournalsAdapter({
      journals: {
        async listByDeclarations() {
          throw new Error("listByDeclarations is not part of this test");
        },
        async listByDeclaration() {
          return { data: [{ id: "not-a-uuid" }], error: null };
        },
      },
      mutations: {
        async post() {
          throw new Error("post is not part of this test");
        },
        async react() {
          throw new Error("react is not part of this test");
        },
      },
    });

    await expect(
      adapter.listDeclarationJournals({
        declarationId: "98444444-0000-0000-0000-000000000001",
      }),
    ).resolves.toEqual({
      ok: false,
      error: {
        functionName: "list_declaration_journals",
        kind: "payload_invalid",
      },
    });
  });

  it("surfaces stable journal mutation codes without losing function context", async () => {
    const adapter = createJournalsAdapter({
      journals: {
        async listByDeclarations() {
          throw new Error("listByDeclarations is not part of this test");
        },
        async listByDeclaration() {
          return { data: [], error: null };
        },
      },
      mutations: {
        async post() {
          return {
            data: {
              ok: false,
              code: "journal_already_exists_for_day",
              journalId: null,
              declarationId: "98444444-0000-0000-0000-000000000002",
              declarationStatus: "open",
            },
            error: null,
          };
        },
        async react() {
          return {
            data: {
              ok: false,
              code: "invalid_reaction",
              journalId: "98444444-0000-0000-0000-000000000003",
            },
            error: null,
          };
        },
      },
    });

    await expect(
      adapter.postJournal({
        body: "今日は作業ログを共有する",
        declarationId: "98444444-0000-0000-0000-000000000002",
        requestId: "98444444-0000-0000-0000-000000000010",
      }),
    ).resolves.toEqual({
      ok: false,
      error: {
        functionName: "post_journal",
        kind: "stable_code",
        stableCode: "journal_already_exists_for_day",
      },
    });

    await expect(
      adapter.reactToJournal({
        journalId: "98444444-0000-0000-0000-000000000003",
        reaction: "maybe",
        requestId: "98444444-0000-0000-0000-000000000011",
      }),
    ).resolves.toEqual({
      ok: false,
      error: {
        functionName: "react_to_journal",
        kind: "stable_code",
        stableCode: "invalid_reaction",
      },
    });
  });
});
