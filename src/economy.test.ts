import { describe, expect, it } from "vitest";
import {
  ACHIEVER_BONUS_MAX,
  ACHIEVER_BONUS_MIN,
  achieverBonus,
  type Bet,
  calculateOdds,
  canPlaceBet,
  isBroke,
  MAX_BET,
  MIN_BET,
  maxBetFor,
  rankFor,
  settle,
  unlockedStamps,
} from "./economy";

describe("calculateOdds", () => {
  it("プロトタイプのゴールデン値と一致する (350/850)", () => {
    const r = calculateOdds(350, 850);
    expect(r.doOdds).toBeCloseTo(1200 / 350, 10);
    expect(r.noOdds).toBeCloseTo(1200 / 850, 10);
    expect(r.doubt).toBe(71);
  });

  it("五分五分は 2.00 倍 (100/100)", () => {
    const r = calculateOdds(100, 100);
    expect(r.doOdds).toBe(2);
    expect(r.noOdds).toBe(2);
    expect(r.doubt).toBe(50);
  });

  it("プールが空でも NaN を返さない", () => {
    const r = calculateOdds(0, 0);
    expect(r.doubt).toBe(0);
    expect(Number.isNaN(r.doOdds)).toBe(false);
  });
});

describe("settle", () => {
  it("単純な 1 対 1: 勝者が総取り、敗者が最大の疑い手になる", () => {
    const bets: Bet[] = [
      { userId: "a", side: "do", amount: 100 },
      { userId: "b", side: "no", amount: 100 },
    ];
    const s = settle(bets, "do");
    expect(s.kind).toBe("settled");
    expect(s.lines).toEqual([
      { userId: "a", side: "do", stake: 100, payout: 200, net: 100 },
      { userId: "b", side: "no", stake: 100, payout: 0, net: -100 },
    ]);
    expect(s.remainder).toBe(0);
    expect(s.biggestDoubter).toBe("b");
    expect(s.biggestBeliever).toBeNull();
  });

  it("持ち分比例で分配し、端数は切り捨てる", () => {
    const bets: Bet[] = [
      { userId: "a", side: "do", amount: 100 },
      { userId: "b", side: "do", amount: 100 },
      { userId: "c", side: "no", amount: 51 },
    ];
    const s = settle(bets, "do");
    // 総 251 / 勝ち 200 → 各 floor(125.5) = 125、端数 1 が消滅
    expect(s.lines[0]?.payout).toBe(125);
    expect(s.lines[1]?.payout).toBe(125);
    expect(s.remainder).toBe(1);
    // ゼロサム検算: 配当合計 + 端数 = 総プール
    const paid = s.lines.reduce((acc, l) => acc + l.payout, 0);
    expect(paid + s.remainder).toBe(s.totalPool);
  });

  it("勝ち側に誰もいなければ全員返金", () => {
    const bets: Bet[] = [
      { userId: "a", side: "no", amount: 300 },
      { userId: "b", side: "no", amount: 200 },
    ];
    const s = settle(bets, "do");
    expect(s.kind).toBe("refund");
    expect(s.lines.every((l) => l.payout === l.stake && l.net === 0)).toBe(true);
    expect(s.biggestDoubter).toBeNull();
  });

  it("負け側が空なら元返し (オッズ 1.0 相当)", () => {
    const bets: Bet[] = [{ userId: "a", side: "do", amount: 500 }];
    const s = settle(bets, "do");
    expect(s.kind).toBe("settled");
    expect(s.lines[0]?.payout).toBe(500);
    expect(s.lines[0]?.net).toBe(0);
  });

  it("賭けゼロでも壊れない", () => {
    const s = settle([], "no");
    expect(s.kind).toBe("refund");
    expect(s.lines).toEqual([]);
    expect(s.totalPool).toBe(0);
  });

  it("最大の疑い手は同額なら先着", () => {
    const bets: Bet[] = [
      { userId: "a", side: "do", amount: 100 },
      { userId: "first", side: "no", amount: 300 },
      { userId: "second", side: "no", amount: 300 },
    ];
    expect(settle(bets, "do").biggestDoubter).toBe("first");
  });

  it("失敗時は最大の信じ手を返す", () => {
    const bets: Bet[] = [
      { userId: "a", side: "do", amount: 100 },
      { userId: "b", side: "do", amount: 400 },
      { userId: "c", side: "no", amount: 200 },
    ];
    const s = settle(bets, "no");
    expect(s.biggestBeliever).toBe("b");
    expect(s.biggestDoubter).toBeNull();
  });
});

describe("achieverBonus", () => {
  it("五分五分 (オッズ2.0) は 200pt", () => {
    expect(achieverBonus(100, 100)).toBe(200);
  });

  it("疑い一色は上限で頭打ち", () => {
    expect(achieverBonus(100, 900)).toBe(ACHIEVER_BONUS_MAX);
  });

  it("応援一色でも下限を割らない", () => {
    // オッズ 1000/900 = 1.11 → floor(111) = 111
    expect(achieverBonus(900, 100)).toBe(111);
  });

  it("誰も賭けていなければ下限", () => {
    expect(achieverBonus(0, 0)).toBe(ACHIEVER_BONUS_MIN);
  });
});

describe("残高と賭けの制約", () => {
  it("破産ライン: 残高が MIN_BET を割ると賭けられない", () => {
    expect(isBroke(99)).toBe(true);
    expect(isBroke(100)).toBe(false);
    expect(maxBetFor(99)).toBe(0);
  });

  it("上限は min(残高, MAX_BET)", () => {
    expect(maxBetFor(1200)).toBe(1200);
    expect(maxBetFor(20000)).toBe(MAX_BET);
  });

  it("canPlaceBet は 1 宣言 1 回・範囲・整数を検査する", () => {
    expect(canPlaceBet(1200, 100, false)).toBe(true);
    expect(canPlaceBet(1200, 1200, false)).toBe(true);
    expect(canPlaceBet(1200, 1201, false)).toBe(false);
    expect(canPlaceBet(1200, 99, false)).toBe(false);
    expect(canPlaceBet(1200, 100.5, false)).toBe(false);
    expect(canPlaceBet(1200, 100, true)).toBe(false);
    expect(canPlaceBet(MIN_BET - 1, 100, false)).toBe(false);
  });
});

describe("収支ランクとスタンプ解放", () => {
  it("初期 (収支0) は客人、マイナスで見習いに落ちる", () => {
    expect(rankFor(0).key).toBe("D");
    expect(rankFor(-1).key).toBe("E");
  });

  it("閾値の境界: 499/500, 2999/3000", () => {
    expect(rankFor(499).key).toBe("D");
    expect(rankFor(500).key).toBe("C");
    expect(rankFor(2999).key).toBe("B");
    expect(rankFor(3000).key).toBe("A");
  });

  it("スタンプは累積解放。最下層は「がんばれ」のみ", () => {
    expect(unlockedStamps(-500)).toEqual(["がんばれ"]);
    expect(unlockedStamps(0)).toEqual(["がんばれ", "本当に?"]);
    expect(unlockedStamps(3000)).toEqual([
      "がんばれ",
      "本当に?",
      "知ってた",
      "見てるぞ",
      "言うだけならタダ",
    ]);
  });

  it("「言うだけならタダ」は最上位のみ", () => {
    expect(unlockedStamps(2999)).not.toContain("言うだけならタダ");
  });
});
