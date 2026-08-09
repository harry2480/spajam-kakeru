/**
 * backend が返す stable code を、そのまま画面に出せる日本語へ落とす。
 *
 * stable code は RPC / Edge Function の契約であり、文言はここだけで持つ。
 * 未知の code が来たら `null` を返し、呼び出し側が汎用文言にフォールバックする。
 */
const stableCodeMessages: Readonly<Record<string, string>> = {
  already_bet: "この宣言にはすでに賭けています。",
  deadline_expired: "締切を過ぎているため、もう賭けられません。",
  declaration_not_found: "宣言が見つかりませんでした。",
  duplicate_active_declaration: "進行中の宣言があります。先にそちらを終わらせてください。",
  evidence_window_closed: "証拠の受付期間が終了しています。",
  forbidden_owner: "自分の宣言には賭けられません。",
  handle_taken: "そのハンドルはすでに使われています。",
  idempotency_conflict: "同じ操作が二重に送られました。画面を更新してやり直してください。",
  insufficient_balance: "手持ちPが足りません。",
  internal_error: "サーバー側で処理に失敗しました。時間をおいて試してください。",
  invalid_amount: "賭けPの指定が不正です。",
  invalid_body: "本文の内容が不正です。",
  invalid_deadline_kind: "期限の指定が不正です。",
  invalid_handle: "ハンドルの形式が不正です。",
  invalid_object_mime_type: "この画像形式には対応していません。",
  invalid_object_path: "アップロード先の指定が不正です。",
  invalid_object_size: "画像のサイズが上限を超えています。",
  invalid_outcome: "判定結果の指定が不正です。",
  invalid_reaction: "リアクションの指定が不正です。",
  invalid_request: "リクエストの内容が不正です。",
  invalid_side: "賭ける側の指定が不正です。",
  invalid_state: "いまの状態ではこの操作はできません。",
  journal_already_exists_for_day: "日誌は1日1回までです。",
  journal_not_found: "日誌が見つかりませんでした。",
  not_anonymous: "匿名セッションではないため初期化できません。",
  not_found: "対象が見つかりませんでした。",
  object_not_found: "アップロードした画像が見つかりません。",
  object_not_owned: "この画像を提出する権限がありません。",
  treasury_exhausted: "配布できるPが尽きています。運営に連絡してください。",
  unauthenticated: "セッションが切れています。画面を更新してください。",
  unverifiable: "達成の基準が外から確認できません。",
};

/**
 * 各ドメインの `*AdapterError` に共通する読み取り可能な形。
 * 実体は判別可能ユニオンだが、表示に必要なのはこの範囲だけ。
 */
export type AdapterErrorLike = {
  readonly details?: string;
  readonly functionName?: string;
  readonly kind: string;
  readonly message?: string;
  readonly stableCode?: string;
};

const genericMessages: Readonly<Record<string, string>> = {
  auth_session_invalid: "セッションを復元できませんでした。画面を更新してください。",
  auth_session_missing: "セッションがありません。画面を更新してください。",
  auth_sign_in_failed: "匿名ログインに失敗しました。",
  payload_invalid: "サーバーの応答を解釈できませんでした。",
  rpc_payload_invalid: "サーバーの応答を解釈できませんでした。",
};

export const describeStableCode = (stableCode: string): string | null =>
  stableCodeMessages[stableCode] ?? null;

export const describeAdapterError = (error: AdapterErrorLike): string => {
  if (error.stableCode !== undefined) {
    return describeStableCode(error.stableCode) ?? `処理に失敗しました（${error.stableCode}）。`;
  }

  const generic = genericMessages[error.kind];

  if (generic !== undefined) {
    return generic;
  }

  if (error.kind === "transport_failed" || error.kind === "rpc_failed") {
    return "通信に失敗しました。接続を確認してください。";
  }

  return `処理に失敗しました（${error.kind}）。`;
};
