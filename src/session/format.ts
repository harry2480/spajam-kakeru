const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/**
 * 締切までの残りを賭場カードの表記（「残り 2日」「残り 18時間」）に落とす。
 * 締切を過ぎていたら猶予期間の表示に切り替える。
 */
export const formatRemaining = (dueAtIso: string, nowMs: number): string => {
  const dueAtMs = Date.parse(dueAtIso);

  if (Number.isNaN(dueAtMs)) {
    return "残り —";
  }

  const remainingMs = dueAtMs - nowMs;

  if (remainingMs <= 0) {
    return remainingMs > -DAY_MS ? "締切超過・猶予中" : "締切済み";
  }

  if (remainingMs >= DAY_MS) {
    return `残り ${Math.floor(remainingMs / DAY_MS).toString()}日`;
  }

  if (remainingMs >= HOUR_MS) {
    return `残り ${Math.floor(remainingMs / HOUR_MS).toString()}時間`;
  }

  return `残り ${Math.max(1, Math.floor(remainingMs / (60 * 1000))).toString()}分`;
};

/**
 * オッズ画面の「残り 2日 14時間」表記。
 */
export const formatRemainingLong = (dueAtIso: string, nowMs: number): string => {
  const dueAtMs = Date.parse(dueAtIso);

  if (Number.isNaN(dueAtMs)) {
    return "—";
  }

  const remainingMs = dueAtMs - nowMs;

  if (remainingMs <= 0) {
    return "締切済み";
  }

  const days = Math.floor(remainingMs / DAY_MS);
  const hours = Math.floor((remainingMs % DAY_MS) / HOUR_MS);

  if (days === 0) {
    return `${hours.toString()}時間`;
  }

  return `${days.toString()}日 ${hours.toString()}時間`;
};
