import { describe, expect, it } from "vitest";

import { describeAdapterError, describeStableCode } from "./messages.ts";

describe("describeStableCode", () => {
  it("maps a known backend stable code to display copy", () => {
    expect(describeStableCode("insufficient_balance")).toBe("手持ちPが足りません。");
  });

  it("returns null for an unknown code so callers can fall back", () => {
    expect(describeStableCode("some_future_code")).toBeNull();
  });
});

describe("describeAdapterError", () => {
  it("prefers the stable code over the error kind", () => {
    expect(
      describeAdapterError({
        functionName: "place_bet",
        kind: "stable_code",
        stableCode: "already_bet",
      }),
    ).toBe("この宣言にはすでに賭けています。");
  });

  it("keeps an unknown stable code visible instead of swallowing it", () => {
    expect(
      describeAdapterError({
        functionName: "place_bet",
        kind: "stable_code",
        stableCode: "some_future_code",
      }),
    ).toBe("処理に失敗しました（some_future_code）。");
  });

  it("collapses both transport failure kinds to one network message", () => {
    expect(describeAdapterError({ details: "fetch failed", kind: "transport_failed" })).toBe(
      "通信に失敗しました。接続を確認してください。",
    );
    expect(describeAdapterError({ details: "fetch failed", kind: "rpc_failed" })).toBe(
      "通信に失敗しました。接続を確認してください。",
    );
  });

  it("describes session kinds that carry no stable code", () => {
    expect(describeAdapterError({ kind: "auth_session_missing" })).toBe(
      "セッションがありません。画面を更新してください。",
    );
  });
});
