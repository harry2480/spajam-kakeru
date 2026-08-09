/* biome-ignore-all lint/a11y/useButtonType: this mock contains no forms; every button is an action */
/* biome-ignore-all lint/correctness/useUniqueElementIds: SVG defs and the single sheet are rendered once */
import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react";

export type ViewName =
  | "home"
  | "empty"
  | "declare"
  | "check"
  | "odds"
  | "floor"
  | "rank"
  | "judge"
  | "result";
type Density = "loose" | "normal" | "tight";
type Outcome = "win" | "lose";
type HomeTheme =
  | "poster"
  | "invitation"
  | "board"
  | "rope"
  | "ledger"
  | "silk"
  | "fight"
  | "afterhours"
  | "neon"
  | "plate"
  | "marquee"
  | "fan"
  | "vault";
type BetSide = "do" | "no";
type ReactionId = "cheer" | "doubt" | "free" | "trust";

type ReviewResult = { ok: true; proof: string } | { ok: false; reason: string };

type ReactionEntry = {
  counts: Record<ReactionId, number>;
  picked: ReactionId | null;
};

type FloorItem = {
  who: string;
  text: string;
  left: string;
  doPool: number;
  noPool: number;
  entries: number;
  streak: number;
  logs: string[];
  myBet: BetSide | null;
  betAmount: number | null;
};

const BET_UNIT = 100;

const REACTIONS: ReadonlyArray<{ id: ReactionId; label: string }> = [
  { id: "cheer", label: "がんばれ！" },
  { id: "doubt", label: "本当に？" },
  { id: "free", label: "言うだけならタダ" },
  { id: "trust", label: "信じてる" },
];

const VAGUE_WORDS = [
  "やる気",
  "頑張",
  "がんば",
  "意識",
  "ちゃんと",
  "なるべく",
  "大事に",
  "前向き",
  "努力",
  "気をつけ",
  "本気",
];

const PROOF_RULES = [
  {
    words: ["ジム", "走", "ラン", "散歩", "行く", "登", "旅", "出社"],
    proof: "現地での写真、または位置情報",
  },
  { words: ["読", "本", "積"], proof: "読み終えたページの写真" },
  {
    words: ["実装", "コード", "push", "リリース", "提出", "履歴書", "応募", "出す", "送"],
    proof: "提出先のURL、またはスクリーンショット",
  },
  { words: ["起き", "早起き", "寝"], proof: "起床時刻のスクリーンショット" },
  { words: ["掃除", "片付", "洗", "料理", "作る"], proof: "ビフォー／アフターの写真" },
  {
    words: ["勉強", "解く", "過去問", "単語", "覚え"],
    proof: "解答ページの写真、または学習記録のスクリーンショット",
  },
  { words: ["やめ", "断", "禁"], proof: "期間中の利用記録のスクリーンショット" },
] as const;

export const reviewDeclaration = (text: string): ReviewResult => {
  const normalized = text.trim();
  if (normalized.length < 3) {
    return { ok: false, reason: "宣言が短すぎて、何を達成するのか読み取れません。" };
  }
  const vague = VAGUE_WORDS.find((word) => normalized.includes(word));
  if (vague) {
    return { ok: false, reason: `「${vague}」は、達成したかどうかを外から見分けられません。` };
  }
  const rule = PROOF_RULES.find(({ words }) => words.some((word) => normalized.includes(word)));
  if (!rule) {
    return {
      ok: false,
      reason:
        "この宣言を証明する手段が見つかりませんでした。何をすれば達成なのかを具体的に書いてください。",
    };
  }
  return { ok: true, proof: rule.proof };
};

export const floorItems: FloorItem[] = [
  {
    who: "@kenta",
    text: "日曜までにポートフォリオを公開する",
    left: "残り 18時間",
    doPool: 360,
    noPool: 740,
    entries: 42,
    streak: 5,
    logs: ["トップページまで完成。あとは作品詳細。", "やっと構成が決まった。"],
    myBet: null,
    betAmount: null,
  },
  {
    who: "@mio",
    text: "今月中に5kmを30分で走る",
    left: "残り 2日",
    doPool: 820,
    noPool: 490,
    entries: 31,
    streak: 6,
    logs: ["4.2kmを27分。もう少し。"],
    myBet: null,
    betAmount: null,
  },
  {
    who: "@satoshi",
    text: "金曜までに積んでいる本を1冊読み切る",
    left: "残り 3日",
    doPool: 180,
    noPool: 620,
    entries: 18,
    streak: 0,
    logs: ["まだ92ページ。今夜が勝負。"],
    myBet: null,
    betAmount: null,
  },
  {
    who: "@nana",
    text: "来週までに朝7時起きを5日続ける",
    left: "残り 5日",
    doPool: 610,
    noPool: 390,
    entries: 27,
    streak: 1,
    logs: ["Day 2。今日は6:54。"],
    myBet: null,
    betAmount: null,
  },
  {
    who: "@takumi",
    text: "土曜までに部屋の段ボールを全部捨てる",
    left: "残り 6日",
    doPool: 230,
    noPool: 770,
    entries: 23,
    streak: 2,
    logs: ["玄関の3箱だけ片づけた。"],
    myBet: null,
    betAmount: null,
  },
];

const createInitialReactions = () => {
  const entries: Record<string, ReactionEntry> = {};
  floorItems.forEach((item, itemIndex) => {
    item.logs.forEach((_, logIndex) => {
      entries[`${itemIndex}:${logIndex}`] = {
        counts: {
          cheer: 4 + (((itemIndex + 2) * (logIndex + 3)) % 8),
          doubt: (itemIndex * 3 + logIndex) % 5,
          free: (itemIndex + logIndex * 2) % 4,
          trust: 1 + (((itemIndex + 1) * (logIndex + 1)) % 6),
        },
        picked: null,
      };
    });
  });
  return entries;
};

export const calculateOdds = (doPool: number, noPool: number) => {
  const total = doPool + noPool;
  return {
    doOdds: total / Math.max(doPool, 1),
    noOdds: total / Math.max(noPool, 1),
    doubt: Math.round((noPool / total) * 100),
  };
};

const HOME_HINT: Record<HomeTheme, string> = {
  poster: "NEW 01：毎週の勝負をライブ／興行ポスターとして見せる本命案",
  invitation: "NEW 02：会員制賭場の招待券。静かで上品な入口",
  board: "NEW 03：賭場の熱量を数字で見せるライブ掲示盤",
  rope: "NEW 04：ベルベットロープと扉で、入場する体験を作る",
  ledger: "NEW 05：宣言と持ち点を記録するハイローラー台帳",
  silk: "NEW 06：チップを反復する、版ズレしたシルクスクリーン",
  fight: "NEW 07：YOU vs THIS WEEK。今週を対戦相手にする興行札",
  afterhours: "NEW 08：閉店後の静かな賭場。宣言で照明が点く入口",
  neon: "A ネオンサイン：光の放射とロゴの発光で格式を出す",
  plate: "B 金属彫刻：ロゴを金属プレートに刻んだ重厚な入口",
  marquee: "C 電飾看板：縁の電球が点滅する、劇場の看板のような呼び込み",
  fan: "D カード扇：トランプを扇形に広げた華やかな入口",
  vault: "E 金庫：金庫の扉を思わせる円形の重厚な入口",
};

const SILK_MARKS = ["●", "♣", "●", "♣", "●", "♣", "●", "♣", "●"] as const;
const RESULT_MARKS = [
  "◆",
  "$",
  "♣",
  "◆",
  "$",
  "♣",
  "◆",
  "$",
  "♣",
  "◆",
  "$",
  "♣",
  "◆",
  "$",
] as const;

const SvgDefs = () => (
  <svg className="svg-defs" aria-hidden="true" focusable="false">
    <defs>
      <g id="chip">
        <circle
          cx="50"
          cy="54"
          r="43"
          fill="currentColor"
          stroke="rgba(0,0,0,.55)"
          strokeWidth="3"
          opacity=".62"
        />
        <circle cx="50" cy="48" r="44" fill="currentColor" />
        <circle
          cx="50"
          cy="48"
          r="38"
          fill="none"
          stroke="#F5F2EA"
          strokeWidth="9"
          strokeDasharray="12 19.84"
        />
        <circle cx="50" cy="48" r="44" fill="none" stroke="rgba(0,0,0,.4)" strokeWidth="2" />
        <path
          d="M25 35c9-14 31-19 48-7"
          fill="none"
          stroke="rgba(255,255,255,.24)"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </g>
      <g id="suit-spade">
        <path
          fill="currentColor"
          d="M12 2C12 2 3.5 9 3.5 13.8c0 2.6 2 4.2 4.2 4.2 1.6 0 2.7-.9 3.2-1.6-.3 2.2-1.1 3.8-2.2 4.4h6.6c-1.1-.6-1.9-2.2-2.2-4.4.5.7 1.6 1.6 3.2 1.6 2.2 0 4.2-1.6 4.2-4.2C20.5 9 12 2 12 2z"
        />
      </g>
      <g id="suit-heart">
        <path
          fill="currentColor"
          d="M12 21.2S3.2 15.3 3.2 9.5A4.8 4.8 0 0 1 12 6.8a4.8 4.8 0 0 1 8.8 2.7c0 5.8-8.8 11.7-8.8 11.7z"
        />
      </g>
      <g id="suit-diamond">
        <path fill="currentColor" d="M12 1.8l7.6 10.2L12 22.2 4.4 12z" />
      </g>
      <g id="suit-club">
        <path
          fill="currentColor"
          d="M12 2.2a4.2 4.2 0 0 0-3.4 6.7A4.2 4.2 0 1 0 7.8 17c1.1 0 2-.4 2.7-1.1-.2 2.2-1 3.8-2.1 4.9h7.2c-1.1-1.1-1.9-2.7-2.1-4.9.7.7 1.6 1.1 2.7 1.1a4.2 4.2 0 1 0-.8-8.1A4.2 4.2 0 0 0 12 2.2z"
        />
      </g>
      <g id="chess-king" fill="currentColor">
        <path d="M29 2h6v7h7v6h-7v8h-6v-8h-7V9h7z" />
        <path d="M22 24h20l6 10-8 15H24l-8-15z" />
        <path d="M20 47h24l4 8H16zM13 57h38v9H13z" />
      </g>
      <g id="chess-queen" fill="currentColor">
        <circle cx="13" cy="12" r="4" />
        <circle cx="32" cy="6" r="4" />
        <circle cx="51" cy="12" r="4" />
        <path d="m12 18 10 12 10-17 10 17 10-12-7 30H19z" />
        <path d="M18 47h28l4 8H14zM11 57h42v9H11z" />
      </g>
      <g id="chess-bishop" fill="currentColor">
        <path d="M32 5c10 8 15 15 15 23 0 7-5 12-11 14l-4-9 7-13-10 10-4-9 5-15z" />
        <path d="M23 39h18l6 16H17zM13 57h38v9H13z" />
      </g>
    </defs>
  </svg>
);

const HomeStats = ({ pt, streak, live }: { pt: number; streak: number; live: number }) => (
  <div className="home__stats">
    <div>
      <b>{streak}</b>
      <span>連続達成</span>
    </div>
    <div>
      <b>{pt.toLocaleString()}</b>
      <span>手持ちP</span>
    </div>
    <div>
      <b>{live}</b>
      <span>進行中</span>
    </div>
  </div>
);

const HomeActions = ({ go }: { go: (view: ViewName) => void }) => (
  <div className="home__actions">
    <button className="btn btn--fill" onClick={() => go("declare")}>
      今週の宣言をする
    </button>
    <button className="btn" onClick={() => go("floor")}>
      賭場へ入る
    </button>
  </div>
);

const NewHome = ({
  theme,
  pt,
  streak,
  live,
  go,
}: {
  theme: HomeTheme;
  pt: number;
  streak: number;
  live: number;
  go: (view: ViewName) => void;
}) => {
  const stats = <HomeStats pt={pt} streak={streak} live={live} />;
  const actions = <HomeActions go={go} />;

  if (theme === "poster")
    return (
      <div className="concept concept--poster">
        <div className="poster__repeat" aria-hidden="true">
          CANBLE
          <br />
          CANBLE
          <br />
          CANBLE
        </div>
        <h1 className="poster__logo">
          <span>CAN</span>
          <span>BLE</span>
        </h1>
        <p className="poster__copy">
          言え。<em>賭けろ。</em>
          <br />
          やり切れ。
        </p>
        <div className="poster__bill">
          <b>今週</b>
          <span>{live}件の宣言</span>
          <span>賭け総額 24,800 P</span>
        </div>
        {stats}
        {actions}
      </div>
    );

  if (theme === "invitation")
    return (
      <div className="concept concept--invitation">
        <div className="invite__ticket">
          <span className="invite__suit">♠</span>
          <h1>CANBLE</h1>
          <p>あなたを今週の勝負へ招待します。</p>
          <div className="invite__rule" />
          {stats}
          <p className="invite__date">今週の日曜 23:59まで</p>
        </div>
        {actions}
      </div>
    );

  if (theme === "board")
    return (
      <div className="concept concept--board led-grid">
        <div className="board__top">
          <span>● 受付中</span>
        </div>
        <h1>
          今週も、
          <br />
          勝負が動いている。
        </h1>
        <div className="board__numbers">
          <div>
            <span>宣言</span>
            <b>{live}</b>
            <i>件</i>
          </div>
          <div>
            <span>賭け総額</span>
            <b>24,800</b>
            <i>P</i>
          </div>
          <div>
            <span>締切まで</span>
            <b>2:14</b>
            <i>日</i>
          </div>
        </div>
        <div className="board__ticker">
          <span>ジムへ行く 3.4倍　　@yamada 的中率92%　　新しい賭け +500P</span>
        </div>
        {actions}
      </div>
    );

  if (theme === "rope")
    return (
      <div className="concept concept--rope">
        <div className="rope__doors" aria-hidden="true">
          <i />
          <i />
          <b>CANBLE</b>
        </div>
        <div className="rope__cord" aria-hidden="true">
          <i />
          <span />
          <i />
        </div>
        <div className="rope__content">
          <h1>
            今夜の賭場は
            <br />
            もう開いている。
          </h1>
          {stats}
          {actions}
        </div>
      </div>
    );

  if (theme === "ledger")
    return (
      <div className="concept concept--ledger">
        <h1>今週の記録</h1>
        <div className="ledger__sheet">
          <div>
            <span>参加者</span>
            <b>@YOU</b>
          </div>
          <div>
            <span>手持ち</span>
            <b>{pt.toLocaleString()} P</b>
          </div>
          <div>
            <span>連続達成</span>
            <b>{streak}週</b>
          </div>
          <div>
            <span>進行中</span>
            <b>{live}件</b>
          </div>
          <p>署名することは、今週を賭けること。</p>
        </div>
        {actions}
      </div>
    );

  if (theme === "silk")
    return (
      <div className="concept concept--silk">
        <div className="silk__grid" aria-hidden="true">
          {SILK_MARKS.map((mark, index) => (
            <i key={`silk-${index + 1}-${mark}`}>
              <span>{mark}</span>
            </i>
          ))}
        </div>
        <div className="silk__band">
          <h1>CANBLE</h1>
          <b>賭けられるほど、やれる。</b>
        </div>
        <div className="silk__bottom">
          {stats}
          {actions}
        </div>
      </div>
    );

  if (theme === "fight")
    return (
      <div className="concept concept--fight">
        <h1>
          <span>YOU</span>
          <i>VS</i>
          <span>
            THIS
            <br />
            WEEK
          </span>
        </h1>
        <div className="fight__card">
          <p>言ったことを、やり切れるか。</p>
          <span>日曜 23:59まで</span>
        </div>
        {stats}
        {actions}
      </div>
    );

  return (
    <div className="concept concept--afterhours">
      <div className="after__halo" aria-hidden="true" />
      <div className="after__table" aria-hidden="true">
        <span className="after__rail">
          <i />
        </span>
        <i className="after__chip" />
        <b>CANBLE</b>
      </div>
      <div className="after__chair" aria-hidden="true" />
      <div className="after__content">
        {stats}
        {actions}
      </div>
    </div>
  );
};

// ---------- ホーム：旧5案を比較用に保持し、新8案は専用の構図で出し分ける ----------
const HomeView = ({
  theme,
  pt,
  streak,
  live,
  go,
}: {
  theme: HomeTheme;
  pt: number;
  streak: number;
  live: number;
  go: (view: ViewName) => void;
}) => {
  const legacy = ["neon", "plate", "marquee", "fan", "vault"].includes(theme);
  if (!legacy)
    return (
      <section className="view view--home is-on" data-view="home" data-home={theme}>
        <NewHome theme={theme} pt={pt} streak={streak} live={live} go={go} />
      </section>
    );
  return (
    <section className="view view--home is-on" data-view="home" data-home={theme}>
      <div className="home__deco" aria-hidden="true">
        <div className="home__rays" />
        <div className="home__arch" />
        <div className="home__bulbs">
          {Array.from({ length: 16 }).map((_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: 純粋な装飾ドット。順序も個数も変わらない
            <i key={i} />
          ))}
        </div>
        <svg className="home__suits" viewBox="0 0 108 24" aria-hidden="true">
          <use href="#suit-spade" x="0" />
          <use href="#suit-heart" x="28" />
          <use href="#suit-diamond" x="56" />
          <use href="#suit-club" x="84" />
        </svg>
        <div className="home__fan">
          {Array.from({ length: 5 }).map((_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: 純粋な装飾カード。順序も個数も変わらない
            <i key={i} />
          ))}
        </div>
        <div className="home__chips">
          {Array.from({ length: 3 }).map((_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: 純粋な装飾ボルト。順序も個数も変わらない
            <i key={i} />
          ))}
        </div>
      </div>

      <div className="home__body">
        <h1 className="home__logo">
          <span>CANBLE</span>
        </h1>
        <p className="home__tag">言え。賭けろ。やり切れ。</p>
        <HomeStats pt={pt} streak={streak} live={live} />
        <HomeActions go={go} />
      </div>
    </section>
  );
};

const EmptyView = ({ go }: { go: (view: ViewName) => void }) => (
  <section className="view view--empty is-on">
    <div className="empty__velvet" aria-hidden="true" />
    <div className="empty__invite">
      <svg className="empty__suit" viewBox="0 0 24 24" aria-hidden="true">
        <use href="#suit-spade" />
      </svg>
      <p className="empty__brand">CANBLE</p>
      <h2 className="h-2">
        まだ、何も
        <br />
        宣言していない
      </h2>
      <p className="empty__prompt">目標を宣言しよう</p>
      <button className="btn btn--fill" onClick={() => go("declare")}>
        宣言する
      </button>
    </div>
  </section>
);

const DeclareView = ({
  text,
  setText,
  go,
}: {
  text: string;
  setText: (text: string) => void;
  go: (view: ViewName) => void;
}) => (
  <section className="view view--declare is-on">
    <svg className="blob blob--declare" viewBox="0 0 100 100" aria-hidden="true">
      <use href="#suit-diamond" />
    </svg>
    <div className="view__pad">
      <p className="step">1 / 2</p>
      <h2 className="h-2">何を、いつまでに？</h2>
      <label className="field">
        <span className="field__label">宣言</span>
        <textarea
          rows={3}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="例）今週中にジムへ行く"
        />
      </label>
      <div className="chips">
        <button className="chip" onClick={() => setText("今週中にジムへ行く")}>
          今週中にジムへ行く
        </button>
        <button className="chip" onClick={() => setText("金曜までに履歴書を出す")}>
          金曜までに履歴書を出す
        </button>
        <button className="chip chip--bad" onClick={() => setText("やる気を出す")}>
          やる気を出す
        </button>
      </div>
      <label className="field">
        <span className="field__label">期限</span>
        <select defaultValue="14">
          <option value="6">3日後</option>
          <option value="14">今週の日曜 23:59</option>
          <option value="30">今月末</option>
        </select>
      </label>
      <button className="btn btn--fill" onClick={() => go("check")}>
        審査にかける
      </button>
      <p className="note">証明できない宣言は、受け付けられません。</p>
    </div>
  </section>
);

const CheckView = ({ text, go }: { text: string; go: (view: ViewName) => void }) => {
  const [review, setReview] = useState<ReviewResult | null>(null);

  useEffect(() => {
    setReview(null);
    const timer = window.setTimeout(() => setReview(reviewDeclaration(text)), 1400);
    return () => window.clearTimeout(timer);
  }, [text]);

  const rejected = review?.ok === false;
  return (
    <section
      className={`view view--check is-on${review === null ? " is-reviewing" : rejected ? " is-reject" : " is-accept"}`}
      data-view="check"
    >
      {review !== null && (
        <div className="check__stamp" aria-hidden="true">
          {rejected ? "却下" : "ACCEPTED"}
        </div>
      )}
      <svg className="blob blob--check" viewBox="0 0 100 100" aria-hidden="true">
        <use href="#chip" />
      </svg>
      <div className="view__pad" aria-live="polite">
        <p className="step">2 / 2</p>
        {review === null ? (
          <div className="check__loading">
            <h2 className="h-2">
              審査中
              <span className="dots" aria-hidden="true">
                <i>.</i>
                <i>.</i>
                <i>.</i>
              </span>
            </h2>
            <p className="muted">この宣言を、何で証明できるか調べています。</p>
          </div>
        ) : rejected ? (
          <>
            <p className="verdict verdict--reject">却下</p>
            <blockquote className="quote">「{text || "やる気を出す"}」</blockquote>
            <p className="reason">{review.reason}</p>
            <p className="muted">
              達成したかどうかを、誰も判定できません。
              <br />
              賭けの対象にできない宣言です。
            </p>
            <button className="btn" onClick={() => go("declare")}>
              書き直す
            </button>
          </>
        ) : (
          <>
            <p className="verdict verdict--accept">受理</p>
            <blockquote className="quote">「{text || "今週中にジムへ行く"}」</blockquote>
            <div className="kv">
              <span className="kv__k">証拠の型</span>
              <span className="kv__v">{review.proof}</span>
            </div>
            <div className="kv">
              <span className="kv__k">判定</span>
              <span className="kv__v">AI一次判定＋外した人の異議申し立て</span>
            </div>
            <p className="muted">
              この宣言は賭場に出されます。
              <br />
              あなたは自分に賭けられません。
            </p>
            <button className="btn btn--fill" onClick={() => go("odds")}>
              賭場に出す
            </button>
          </>
        )}
      </div>
    </section>
  );
};

const OddsView = ({ text, go }: { text: string; go: (view: ViewName) => void }) => (
  <section className="view view--odds led-grid is-on">
    <div className="odds__spotlight" aria-hidden="true" />
    <div className="view__pad">
      <div className="odds__slip">
        <div className="odds__top">
          <span>賭け総額 24,800P</span>
          <span className="live">受付中</span>
        </div>
        <p className="odds__label">{text || "今週中にジムへ行く"}</p>
        <div className="odds__figure">
          <span className="odds__num">3.4</span>
          <span className="odds__unit">倍</span>
        </div>
        <p className="odds__delta">前回から +0.28</p>
        <p className="odds__doubt">
          <b>68</b>% が「無理でしょ」
        </p>
        <div className="odds__bar" aria-hidden="true">
          <div className="odds__bar-do" style={{ width: "32%" }} />
        </div>
        <p className="odds__time">
          残り <b>2日 14時間</b>
        </p>
        <hr className="rule" />
        <p className="odds__whisper">誰がいくら賭けたかは、あなたには見えません。</p>
      </div>
      <div className="journal">
        <div className="journal__head">
          <span className="journal__cap">今日の日誌</span>
          <span className="journal__day">4日目</span>
        </div>
        <textarea rows={2} placeholder="今日の進捗を、正直に書く" />
        <button className="btn">投稿する</button>
        <p className="note">1日1回まで。賭場で誰でも読める。</p>
      </div>
      <button className="btn btn--fill" onClick={() => go("judge")}>
        証拠を出す
      </button>
    </div>
    <svg className="blob blob--odds" viewBox="0 0 100 100" aria-hidden="true">
      <use href="#chip" color="#FF1744" />
    </svg>
  </section>
);

const TableBackground = () => (
  <div className="floor__table" aria-hidden="true">
    <div className="table__inner">
      <div className="table__spotlight" />
      <div className="table__felt" />
      <div className="table__silkprint">◆ ● ♣ ◆ ● ♣ ◆ ● ♣</div>
      <div className="table__line" />
      <div className="table__mark">
        <svg className="table__suits" viewBox="0 0 108 24" aria-hidden="true">
          <use href="#suit-spade" x="0" />
          <use href="#suit-heart" x="28" />
          <use href="#suit-diamond" x="56" />
          <use href="#suit-club" x="84" />
        </svg>
        <p className="table__name">CANBLE</p>
      </div>
      <div className="table__rail">
        <span className="table__rail-inlay" />
        <i />
      </div>
      <div className="table__rail table__rail--bottom">
        <span className="table__rail-inlay" />
        <i />
      </div>
    </div>
  </div>
);

// ---------- 賭けPを決めるスロット。.bet を押すと即賭けず、まずこのモーダルを開く ----------
const SlotModal = ({
  item,
  side,
  amount,
  setAmount,
  maxAmount,
  onCancel,
  onConfirm,
}: {
  item: FloorItem;
  side: BetSide;
  amount: number;
  setAmount: (v: number) => void;
  maxAmount: number;
  onCancel: () => void;
  onConfirm: () => void;
}) => {
  const leverRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const digits = String(amount).padStart(4, "0").split("").map(Number);
  const leverProgress = maxAmount === BET_UNIT ? 0 : (amount - BET_UNIT) / (maxAmount - BET_UNIT);

  const clamp = (v: number) => {
    const bounded = Math.min(maxAmount, Math.max(BET_UNIT, v));
    if (bounded === maxAmount) return maxAmount;
    return Math.round(bounded / BET_UNIT) * BET_UNIT;
  };

  const setFromPointer = (clientY: number) => {
    const rect = leverRef.current?.getBoundingClientRect();
    if (!rect) return;
    const handleRadius = 15;
    const travel = Math.max(1, rect.height - handleRadius * 2);
    const progress = Math.min(1, Math.max(0, (clientY - rect.top - handleRadius) / travel));
    setAmount(clamp(BET_UNIT + progress * (maxAmount - BET_UNIT)));
  };

  const onPointerDown = (e: React.PointerEvent) => {
    dragging.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    setFromPointer(e.clientY);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragging.current) return;
    setFromPointer(e.clientY);
  };
  const endDrag = () => {
    dragging.current = false;
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setAmount(clamp(amount - BET_UNIT));
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setAmount(clamp(amount + BET_UNIT));
    }
    if (e.key === "Home") {
      e.preventDefault();
      setAmount(BET_UNIT);
    }
    if (e.key === "End") {
      e.preventDefault();
      setAmount(maxAmount);
    }
  };

  const mult =
    side === "do"
      ? calculateOdds(item.doPool + amount, item.noPool).doOdds
      : calculateOdds(item.noPool + amount, item.doPool).doOdds;
  const payout = Math.round(amount * mult);

  useEffect(() => {
    leverRef.current?.focus();
  }, []);

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: 背景クリックで閉じる、Esc・やめるボタンの3経路のうちの1つ
    // biome-ignore lint/a11y/useKeyWithClickEvents: キーボードでの閉じ方はEscで別途対応済み（documentのkeydownリスナー）
    <div className="slot" onClick={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="slot__machine" role="dialog" aria-modal="true" aria-labelledby="slot-title">
        <div className="slot__head">
          <p className={`slot__side ${side === "do" ? "is-do" : "is-no"}`}>
            {side === "do" ? "やる" : "やらない"}
          </p>
          <p className="slot__title" id="slot-title">
            {item.text}
          </p>
        </div>
        <div className="slot__body">
          <div className="slot__readout">
            <div className="slot__reels" aria-hidden="true">
              {digits.map((d, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: 桁の位置は固定（千/百/十/一）
                <span className="slot__reel" key={i}>
                  <b>{d}</b>
                </span>
              ))}
            </div>
            <p className="slot__unit">P</p>
          </div>
          <div className="slot__lever-console">
            <div className="slot__lever-labels" aria-hidden="true">
              <span>{BET_UNIT}P</span>
              <span>{maxAmount.toLocaleString()}P</span>
            </div>
            <div
              className="slot__lever"
              ref={leverRef}
              role="slider"
              tabIndex={0}
              aria-label="賭けポイント"
              aria-orientation="vertical"
              aria-valuemin={BET_UNIT}
              aria-valuemax={maxAmount}
              aria-valuenow={amount}
              aria-valuetext={`${amount}ポイント`}
              style={{ "--lever-progress": leverProgress } as CSSProperties}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onKeyDown={onKeyDown}
            >
              <i className="slot__lever-groove" />
              <i className="slot__lever-rod" />
              <i className="slot__lever-ball" />
              <i className="slot__lever-pivot" />
            </div>
          </div>
        </div>
        <p className="slot__hint">レバーを下へ引くほど賭け額が増えます</p>
        <p className="slot__payout">
          的中なら <b>{payout.toLocaleString()}</b> P
        </p>
        <div className="slot__acts">
          <button className="btn" onClick={onCancel}>
            やめる
          </button>
          <button className="btn btn--fill" onClick={onConfirm}>
            この額で賭ける
          </button>
        </div>
      </div>
    </div>
  );
};

const FloorView = ({
  density,
  tableOn,
  items,
  openSlot,
  openThread,
}: {
  density: Density;
  tableOn: boolean;
  items: FloorItem[];
  openSlot: (index: number, side: BetSide) => void;
  openThread: (index: number) => void;
}) => (
  <section className="view view--floor is-on" data-skin="card" data-density={density}>
    <div className="floor__spotlight" aria-hidden="true" />
    <div className="floor__head">
      <div>
        <h2 className="h-3">賭場</h2>
      </div>
      <p className="floor__open">
        <i /> {items.length}件受付中
      </p>
    </div>
    {tableOn && <TableBackground />}
    <ul className="floor__list">
      {items.map((item, index) => {
        const odds = calculateOdds(item.doPool, item.noPool);
        const done = item.myBet !== null;
        return (
          <li className="floor__item" key={item.who}>
            {done && (
              <span className={`floor__stake floor__stake--${item.myBet}`} aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
            )}
            <span className="floor__no">{String(index + 1).padStart(2, "0")}</span>
            <p className="floor__who">
              {item.who}
              {item.streak > 0 && <span className="streak">{item.streak}週連続</span>}
            </p>
            <p className="floor__text">{item.text}</p>
            <div className="floor__support" aria-hidden="true">
              <i style={{ width: `${100 - odds.doubt}%` }} />
            </div>
            <div className="floor__meta">
              <span className="floor__time">{item.left}</span>
              <span className="floor__pot">{(item.doPool + item.noPool).toLocaleString()}pt</span>
              <span className="floor__heads">{item.entries}人が参加</span>
            </div>
            <div className="floor__acts">
              <button
                className={`bet bet--do ${item.myBet === "do" ? "is-picked" : ""}`}
                disabled={done}
                onClick={() => openSlot(index, "do")}
              >
                やる<b className="floor__odds">{odds.doOdds.toFixed(2)}倍</b>
              </button>
              <button
                className={`bet bet--no ${item.myBet === "no" ? "is-picked" : ""}`}
                disabled={done}
                onClick={() => openSlot(index, "no")}
              >
                やらない<b className="floor__odds">{odds.noOdds.toFixed(2)}倍</b>
              </button>
            </div>
            {done && (
              <p className="floor__done">{item.betAmount}pt を賭けました。結果は締切に出ます。</p>
            )}
            <p className="floor__latest">
              <span className="floor__latest-day">{item.logs.length}日目</span>
              {item.logs[0]}
            </p>
            <button className="floor__thread" onClick={() => openThread(index)}>
              日誌を読む <b>{item.logs.length}</b>
            </button>
          </li>
        );
      })}
    </ul>
  </section>
);

const RankView = ({
  tab,
  setTab,
}: {
  tab: "hits" | "done";
  setTab: (t: "hits" | "done") => void;
}) => {
  const pieceByRank = { 1: "king", 2: "queen", 3: "bishop" } as const;
  const rows =
    tab === "hits"
      ? [
          ["@yamada", "92", "12/13的中"],
          ["@mio", "88", "9/10的中"],
          ["@ken", "83", "7/8的中"],
          ["@saki", "79", "6/8的中"],
        ]
      : [
          ["@mio", "6", "11/12達成・92%"],
          ["@kenta", "5", "9/11達成・82%"],
          ["@rui", "4", "8/10達成・80%"],
          ["@you", "3", "7/10達成・70%"],
        ];
  return (
    <section className="view view--rank is-on">
      <div className="rank__spotlight" aria-hidden="true" />
      <div className="rank__head">
        <svg className="rank__watermark" viewBox="0 0 108 24" aria-hidden="true">
          <use href="#suit-spade" x="0" />
          <use href="#suit-heart" x="28" />
          <use href="#suit-diamond" x="56" />
          <use href="#suit-club" x="84" />
        </svg>
        <h2 className="h-3">ランキング</h2>
        <div className="rank__segs">
          <button
            className={`rank__seg${tab === "hits" ? " is-on" : ""}`}
            onClick={() => setTab("hits")}
          >
            予想的中
          </button>
          <button
            className={`rank__seg${tab === "done" ? " is-on" : ""}`}
            onClick={() => setTab("done")}
          >
            宣言達成
          </button>
        </div>
      </div>
      <div className="rank__podium">
        {[rows[1], rows[0], rows[2]].map((row, visualIndex) => {
          if (!row) return null;
          const rank = visualIndex === 0 ? 2 : visualIndex === 1 ? 1 : 3;
          return (
            <div className={`rank__seat rank__seat--${rank}`} key={`podium-${row[0]}`}>
              <svg className="rank__piece" viewBox="0 0 64 72" aria-hidden="true">
                <use href={`#chess-${pieceByRank[rank]}`} />
              </svg>
              <span>{rank}</span>
              <b>{row[0]}</b>
              <strong>
                {row[1]}
                <i>{tab === "hits" ? "%" : "週"}</i>
              </strong>
            </div>
          );
        })}
      </div>
      <ol className="rank__list">
        {rows.map((row, index) => (
          <li className="rank__item" key={row[0]}>
            <span className="rank__no">{index + 1}</span>
            <span className="rank__who">{row[0]}</span>
            <span className="rank__sub">{row[2]}</span>
            <span className="rank__rate">
              {row[1]}
              <i>{tab === "hits" ? "%" : "週"}</i>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
};

const JudgeView = ({
  submitted,
  setSubmitted,
  go,
}: {
  submitted: boolean;
  setSubmitted: (submitted: boolean) => void;
  go: (view: ViewName) => void;
}) => (
  <section className="view view--judge is-on">
    <div className="evidence__clips" aria-hidden="true">
      <i />
      <i />
      <i />
      <i />
    </div>
    <svg className="blob blob--judge" viewBox="0 0 100 100" aria-hidden="true">
      <use href="#suit-club" />
    </svg>
    <div className="view__pad">
      <h2 className="h-2">証拠を出す</h2>
      <div className="kv">
        <span className="kv__k">求められている証拠</span>
        <span className="kv__v">ジムでの写真、または位置情報</span>
      </div>
      <button
        className={`dropzone${submitted ? " is-filled" : ""}`}
        onClick={() => setSubmitted(true)}
      >
        {submitted ? "gym-entry.jpg を選択済み" : "タップして提出"}
      </button>
      {submitted && (
        <>
          <p className="muted">証拠を照合できます。一次判定へ進みます。</p>
          <button className="btn btn--fill" onClick={() => go("result")}>
            判定する
          </button>
        </>
      )}
      <p className="note">提出後、外した人だけが異議を申し立てられます。</p>
    </div>
  </section>
);

const ResultView = ({
  text,
  outcome,
  go,
}: {
  text: string;
  outcome: Outcome;
  go: (view: ViewName) => void;
}) => (
  <section className={`view view--result is-on is-${outcome}`}>
    <div className="result__confetti" aria-hidden="true">
      {RESULT_MARKS.map((mark, index) => (
        <i key={`result-${index + 1}-${mark}`}>{mark}</i>
      ))}
    </div>
    <div className="view__pad view__center">
      <p className={`result__verdict is-${outcome}`}>{outcome === "win" ? "達成" : "失敗"}</p>
      <p className="result__declare">{text || "今週中にジムへ行く"}</p>
      <div className="doubter">
        <p className="doubter__cap">{outcome === "win" ? "最大の疑い手" : "最大の信じ手"}</p>
        <p className="doubter__name">@yamada</p>
        <p className="doubter__loss">500 pt を失いました</p>
      </div>
      <p className="muted">
        {outcome === "win"
          ? "やる側 12人に 3.4倍 が配当されました。"
          : "無理でしょ側 28人に 1.5倍 が配当されました。"}
      </p>
      <button className="btn" onClick={() => go("floor")}>
        賭場へ戻る
      </button>
    </div>
    <svg className="blob blob--result" viewBox="0 0 100 100" aria-hidden="true">
      <use href="#chip" color={outcome === "win" ? "#00C853" : "#FF1744"} />
    </svg>
  </section>
);

export const App = () => {
  const [view, setView] = useState<ViewName>("home");
  const [declareText, setDeclareText] = useState("今週中にジムへ行く");
  const [density] = useState<Density>("loose");
  const [tableOn] = useState(true);
  const [outcome] = useState<Outcome>("win");
  const [pt, setPt] = useState(1200);
  const [streak] = useState(3);
  const [homeTheme, setHomeTheme] = useState<HomeTheme>("poster");
  const [decorDensity, setDecorDensity] = useState(72);
  const [homeLightFade, setHomeLightFade] = useState(58);
  const [submitted, setSubmitted] = useState(false);
  const [rankTab, setRankTab] = useState<"hits" | "done">("hits");
  const [threadIndex, setThreadIndex] = useState<number | null>(null);
  const [items, setFloorItems] = useState<FloorItem[]>(floorItems);
  const [reactions, setReactions] = useState<Record<string, ReactionEntry>>(createInitialReactions);
  const [slotState, setSlotState] = useState<{
    index: number;
    side: BetSide;
    amount: number;
  } | null>(null);

  const activeThread = useMemo(
    () => (threadIndex === null ? null : items[threadIndex]),
    [threadIndex, items],
  );

  const go = (next: ViewName) => setView(next);

  // .bet を押すと即座に賭けず、まずスロットモーダルを開く
  const openSlot = (index: number, side: BetSide) => {
    const item = items[index];
    if (!item || item.myBet || pt < BET_UNIT) return;
    setSlotState({
      index,
      side,
      amount: BET_UNIT,
    });
  };
  const closeSlot = () => setSlotState(null);
  const confirmSlot = () => {
    if (!slotState) return;
    const { index, side, amount } = slotState;
    setFloorItems((prev) =>
      prev.map((it, i) =>
        i === index
          ? {
              ...it,
              myBet: side,
              betAmount: amount,
              doPool: side === "do" ? it.doPool + amount : it.doPool,
              noPool: side === "no" ? it.noPool + amount : it.noPool,
            }
          : it,
      ),
    );
    setPt((p) => p - amount);
    closeSlot();
  };

  const toggleReaction = (itemIndex: number, logIndex: number, reactionId: ReactionId) => {
    const key = `${itemIndex}:${logIndex}`;
    setReactions((previous) => {
      const current = previous[key] ?? {
        counts: { cheer: 0, doubt: 0, free: 0, trust: 0 },
        picked: null,
      };
      const counts = { ...current.counts };
      if (current.picked === reactionId) {
        counts[reactionId] = Math.max(0, counts[reactionId] - 1);
        return { ...previous, [key]: { counts, picked: null } };
      }
      if (current.picked !== null) {
        counts[current.picked] = Math.max(0, counts[current.picked] - 1);
      }
      counts[reactionId] += 1;
      return { ...previous, [key]: { counts, picked: reactionId } };
    });
  };

  // Escで閉じる。他の.sheet系と同じ3経路（Esc・背景クリック・明示ボタン）を揃える
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (slotState) setSlotState(null);
      else if (threadIndex !== null) setThreadIndex(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [slotState, threadIndex]);

  const mineView = view === "floor" || view === "rank" || view === "home" ? "empty" : view;

  return (
    <>
      <SvgDefs />
      <div className="stage">
        <header className="stage__head">
          <div>
            <h1 className="wordmark">CANBLE</h1>
            <p className="tagline">応援されるより、疑われたほうが人は動く。</p>
          </div>
          <p className="stamp">REACT MOCK&nbsp;/&nbsp;v0.1</p>
        </header>
        <div className="stage__body">
          <div
            className="phone"
            style={
              {
                "--decor": decorDensity / 100,
                "--home-light-fade": `${homeLightFade}%`,
              } as CSSProperties
            }
          >
            <div className="phone__screen">
              {view === "home" && (
                <HomeView theme={homeTheme} pt={pt} streak={streak} live={items.length} go={go} />
              )}{" "}
              {view === "empty" && <EmptyView go={go} />}{" "}
              {view === "declare" && (
                <DeclareView text={declareText} setText={setDeclareText} go={go} />
              )}{" "}
              {view === "check" && <CheckView text={declareText} go={go} />}{" "}
              {view === "odds" && <OddsView text={declareText} go={go} />}{" "}
              {view === "floor" && (
                <FloorView
                  density={density}
                  tableOn={tableOn}
                  items={items}
                  openSlot={openSlot}
                  openThread={setThreadIndex}
                />
              )}{" "}
              {view === "rank" && <RankView tab={rankTab} setTab={setRankTab} />}{" "}
              {view === "judge" && (
                <JudgeView submitted={submitted} setSubmitted={setSubmitted} go={go} />
              )}{" "}
              {view === "result" && <ResultView text={declareText} outcome={outcome} go={go} />}
            </div>
            <nav className="tabbar">
              <button
                className={`tab${view === "home" ? " is-on" : ""}`}
                onClick={() => go("home")}
              >
                ホーム
              </button>
              <button
                className={`tab${view !== "floor" && view !== "rank" && view !== "home" ? " is-on" : ""}`}
                onClick={() => go(mineView)}
              >
                自分
              </button>
              <button
                className={`tab${view === "floor" ? " is-on" : ""}`}
                onClick={() => go("floor")}
              >
                賭場
              </button>
              <button
                className={`tab${view === "rank" ? " is-on" : ""}`}
                onClick={() => go("rank")}
              >
                ランキング
              </button>
            </nav>

            {slotState &&
              (() => {
                const item = items[slotState.index];
                if (!item) return null;
                return (
                  <SlotModal
                    item={item}
                    side={slotState.side}
                    amount={slotState.amount}
                    maxAmount={Math.max(BET_UNIT, pt)}
                    setAmount={(v) => setSlotState((s) => (s ? { ...s, amount: v } : s))}
                    onCancel={closeSlot}
                    onConfirm={confirmSlot}
                  />
                );
              })()}

            {activeThread && (
              // biome-ignore lint/a11y/noStaticElementInteractions: 背景クリックで閉じる、Esc・×ボタンの3経路のうちの1つ
              // biome-ignore lint/a11y/useKeyWithClickEvents: キーボードでの閉じ方はEscで別途対応済み（documentのkeydownリスナー）
              <div
                className="sheet"
                onClick={(e) => e.target === e.currentTarget && setThreadIndex(null)}
              >
                <div
                  className="sheet__panel"
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="thread-declare"
                >
                  <div className="sheet__head">
                    <div>
                      <p className="sheet__who">{activeThread.who}</p>
                      <p className="sheet__text" id="thread-declare">
                        {activeThread.text}
                      </p>
                    </div>
                    <button
                      className="sheet__close"
                      onClick={() => setThreadIndex(null)}
                      aria-label="閉じる"
                    >
                      ×
                    </button>
                  </div>
                  <ul className="sheet__list">
                    {activeThread.logs.map((log, index) => {
                      const entry = reactions[`${threadIndex}:${index}`] ?? {
                        counts: { cheer: 0, doubt: 0, free: 0, trust: 0 },
                        picked: null,
                      };
                      return (
                        <li className="thread-item" key={log}>
                          <p className="thread-item__day">{index + 1}日目</p>
                          <p className="thread-item__text">{log}</p>
                          <div className="thread-item__reactions">
                            {REACTIONS.map((reaction) => (
                              <button
                                className={`reaction${entry.picked === reaction.id ? " is-picked" : ""}`}
                                key={reaction.id}
                                aria-pressed={entry.picked === reaction.id}
                                onClick={() => toggleReaction(threadIndex ?? 0, index, reaction.id)}
                              >
                                {reaction.label}
                                <b>{entry.counts[reaction.id]}</b>
                              </button>
                            ))}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </div>
            )}
          </div>

          <aside className="demopanel">
            <h2 className="demopanel__title">デモ操作</h2>
            <p className="demopanel__note">
              端末の外にある開発用パネル。実際のアプリには存在しません。
            </p>
            <div className="demopanel__group">
              <p className="demopanel__cap">NEW：構図から異なるホーム8案</p>
              <div className="demopanel__jump">
                {(
                  [
                    "poster",
                    "invitation",
                    "board",
                    "rope",
                    "ledger",
                    "silk",
                    "fight",
                    "afterhours",
                  ] as const
                ).map((t, i) => (
                  <button
                    className={`dbtn dbtn--s${homeTheme === t ? " is-on" : ""}`}
                    onClick={() => setHomeTheme(t)}
                    key={t}
                  >
                    {
                      [
                        "01 ポスター",
                        "02 招待券",
                        "03 ライブ盤",
                        "04 ロープ",
                        "05 台帳",
                        "06 シルク",
                        "07 対戦札",
                        "08 閉店後",
                      ][i]
                    }
                  </button>
                ))}
              </div>
              <p className="demopanel__hint">{HOME_HINT[homeTheme]}</p>
            </div>
            <div className="demopanel__group">
              <p className="demopanel__cap">LEGACY：前バージョン5案</p>
              <div className="demopanel__jump">
                {(["neon", "plate", "marquee", "fan", "vault"] as const).map((t, i) => (
                  <button
                    className={`dbtn dbtn--s${homeTheme === t ? " is-on" : ""}`}
                    onClick={() => setHomeTheme(t)}
                    key={t}
                  >
                    {["A ネオン", "B 金属", "C 電飾", "D カード", "E 金庫"][i]}
                  </button>
                ))}
              </div>
            </div>
            <div className="demopanel__group">
              <label className="prop-control" htmlFor="decor-density">
                <span>装飾密度</span>
                <output>{decorDensity}%</output>
              </label>
              <input
                id="decor-density"
                className="prop-range"
                type="range"
                min="20"
                max="100"
                value={decorDensity}
                onChange={(event) => setDecorDensity(Number(event.target.value))}
              />
              <div className="prop-scale">
                <span>静か</span>
                <span>賑やか</span>
              </div>
            </div>
            <div className="demopanel__group">
              <label className="prop-control" htmlFor="home-light-fade">
                <span>ホーム照明の消え始め</span>
                <output>{homeLightFade}%</output>
              </label>
              <input
                id="home-light-fade"
                className="prop-range"
                type="range"
                min="42"
                max="70"
                value={homeLightFade}
                onChange={(event) => setHomeLightFade(Number(event.target.value))}
              />
              <div className="prop-scale">
                <span>上で消す</span>
                <span>下まで残す</span>
              </div>
            </div>
            <div className="demopanel__group">
              <p className="demopanel__cap">画面へ直接飛ぶ</p>
              <div className="demopanel__jump">
                {(
                  [
                    "home",
                    "empty",
                    "declare",
                    "check",
                    "odds",
                    "floor",
                    "rank",
                    "judge",
                    "result",
                  ] as const
                ).map((item) => (
                  <button
                    className={`dbtn dbtn--s${view === item ? " is-on" : ""}`}
                    onClick={() => go(item)}
                    key={item}
                  >
                    {
                      {
                        home: "ホーム",
                        empty: "空",
                        declare: "宣言",
                        check: "審査",
                        odds: "オッズ",
                        floor: "賭場",
                        rank: "ランキング",
                        judge: "証拠",
                        result: "結果",
                      }[item]
                    }
                  </button>
                ))}
              </div>
            </div>
            <div className="demopanel__group">
              <p className="demopanel__cap">公開版の比較</p>
              <a
                className="dbtn dbtn--link"
                href="https://puppunosuke.github.io/murideshou/previous/"
              >
                直前バージョンを開く
              </a>
            </div>
          </aside>
        </div>
      </div>
    </>
  );
};
