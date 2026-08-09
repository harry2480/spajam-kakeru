// ポイント経済の純粋ロジック。仕様: docs/07-point-economy.md
// UI にもストレージにも依存しない。すべて整数 pt で扱う。

export type BetSide = "do" | "no";

export interface Bet {
  userId: string;
  side: BetSide;
  amount: number;
}

export interface PayoutLine {
  userId: string;
  side: BetSide;
  stake: number;
  payout: number;
  net: number;
}

export interface Settlement {
  kind: "settled" | "refund";
  outcome: BetSide;
  totalPool: number;
  winPool: number;
  losePool: number;
  lines: PayoutLine[];
  /** 切り捨てで消滅した端数 pt */
  remainder: number;
  /** 達成(outcome="do")時のみ: 無理でしょ側の最高額。同額は先着 */
  biggestDoubter: string | null;
  /** 失敗(outcome="no")時のみ: 応援側の最高額。同額は先着 */
  biggestBeliever: string | null;
}

export const INITIAL_BALANCE = 1200;
export const WEEKLY_GRANT = 500;
export const MIN_BET = 100;
export const MAX_BET = 9999;
export const ACHIEVER_BONUS_RATE = 100;
export const ACHIEVER_BONUS_MIN = 100;
export const ACHIEVER_BONUS_MAX = 1000;
/** 1 宣言に対する「無理でしょ」側の人数上限(集中砲火対策) */
export const MAX_DOUBTERS_PER_DECLARATION = 20;

export interface OddsResult {
  doOdds: number;
  noOdds: number;
  doubt: number;
}

// パリミュチュエル: オッズ = 総プール ÷ その側のプール。胴元の取り分ゼロ
export const calculateOdds = (doPool: number, noPool: number): OddsResult => {
  const total = doPool + noPool;
  return {
    doOdds: total / Math.max(doPool, 1),
    noOdds: total / Math.max(noPool, 1),
    doubt: total > 0 ? Math.round((noPool / total) * 100) : 0,
  };
};

/** その残高で賭けられる上限。破産(残高 < MIN_BET)なら 0 */
export const maxBetFor = (balance: number): number =>
  balance < MIN_BET ? 0 : Math.min(MAX_BET, balance);

/** 賭け不可 = 破産状態。観戦とヤジは可能(docs/07 §4) */
export const isBroke = (balance: number): boolean => balance < MIN_BET;

export const canPlaceBet = (balance: number, amount: number, hasExistingBet: boolean): boolean =>
  !hasExistingBet && Number.isInteger(amount) && amount >= MIN_BET && amount <= maxBetFor(balance);

const sumStakes = (bets: readonly Bet[]): number => bets.reduce((acc, b) => acc + b.amount, 0);

const biggestOf = (bets: readonly Bet[]): string | null => {
  let best: Bet | null = null;
  for (const b of bets) {
    if (best === null || b.amount > best.amount) best = b;
  }
  return best === null ? null : best.userId;
};

// 台帳から一括清算する。配当 = floor(総プール × 賭け額 / 勝ち側プール)。
// 勝ち側に誰もいなければ全員返金(docs/07 §2)。
export const settle = (bets: readonly Bet[], outcome: BetSide): Settlement => {
  const winBets = bets.filter((b) => b.side === outcome);
  const loseBets = bets.filter((b) => b.side !== outcome);
  const winPool = sumStakes(winBets);
  const losePool = sumStakes(loseBets);
  const totalPool = winPool + losePool;

  const biggestDoubter = outcome === "do" ? biggestOf(bets.filter((b) => b.side === "no")) : null;
  const biggestBeliever = outcome === "no" ? biggestOf(bets.filter((b) => b.side === "do")) : null;

  if (winPool === 0) {
    return {
      kind: "refund",
      outcome,
      totalPool,
      winPool,
      losePool,
      lines: bets.map((b) => ({
        userId: b.userId,
        side: b.side,
        stake: b.amount,
        payout: b.amount,
        net: 0,
      })),
      remainder: 0,
      biggestDoubter: null,
      biggestBeliever: null,
    };
  }

  let paidOut = 0;
  const lines = bets.map((b) => {
    const payout = b.side === outcome ? Math.floor((totalPool * b.amount) / winPool) : 0;
    paidOut += payout;
    return {
      userId: b.userId,
      side: b.side,
      stake: b.amount,
      payout,
      net: payout - b.amount,
    };
  });

  return {
    kind: "settled",
    outcome,
    totalPool,
    winPool,
    losePool,
    lines,
    remainder: totalPool - paidOut,
    biggestDoubter,
    biggestBeliever,
  };
};

// 達成ボーナス: 本人は賭けられないぶん、疑われて達成した人にシステムが発行する。
// clamp(floor(最終 do オッズ × RATE), MIN, MAX)。失敗・判定不能時は呼ばない。
export const achieverBonus = (doPool: number, noPool: number): number => {
  if (doPool + noPool <= 0) return ACHIEVER_BONUS_MIN;
  const { doOdds } = calculateOdds(doPool, noPool);
  return Math.min(
    ACHIEVER_BONUS_MAX,
    Math.max(ACHIEVER_BONUS_MIN, Math.floor(doOdds * ACHIEVER_BONUS_RATE)),
  );
};

export interface RankTier {
  key: "A" | "B" | "C" | "D" | "E";
  label: string;
  /** このランクに入るシーズン収支の下限 */
  min: number;
  /** このランクで新たに解放されるスタンプ */
  stamp: string;
}

const LOWEST_TIER: RankTier = {
  key: "E",
  label: "見習い",
  min: Number.NEGATIVE_INFINITY,
  stamp: "がんばれ",
};

// 収支が下のランクのスタンプも押せる(累積解放)。docs/07 §5
export const RANK_TIERS: readonly RankTier[] = [
  { key: "A", label: "相場師", min: 3000, stamp: "言うだけならタダ" },
  { key: "B", label: "予想屋", min: 1500, stamp: "見てるぞ" },
  { key: "C", label: "常連", min: 500, stamp: "知ってた" },
  { key: "D", label: "客人", min: 0, stamp: "本当に?" },
  LOWEST_TIER,
];

/** シーズン収支(賭けの Σnet のみ。達成ボーナス・配布は含めない)からランクを引く */
export const rankFor = (seasonNet: number): RankTier =>
  RANK_TIERS.find((t) => seasonNet >= t.min) ?? LOWEST_TIER;

/** そのランク以下のスタンプすべて(弱い順に返す) */
export const unlockedStamps = (seasonNet: number): string[] => {
  const tier = rankFor(seasonNet);
  return RANK_TIERS.filter((t) => t.min <= tier.min)
    .map((t) => t.stamp)
    .reverse();
};
