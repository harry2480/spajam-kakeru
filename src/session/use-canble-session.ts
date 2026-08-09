import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { AuthActor } from "../backend/auth/index.ts";
import type { BetSide, MyBet } from "../backend/betting/index.ts";
import type { DeclarationCard, DeclarationDeadlineKind } from "../backend/declarations/index.ts";
import type { EvidenceMimeType } from "../backend/evidence/index.ts";
import type { DeclarationJournal, JournalReactionKind } from "../backend/journals/index.ts";
import type { BettorRanking, OwnerRanking } from "../backend/rankings/index.ts";
import {
  type CanbleRuntime,
  createCanbleRuntime,
  readBrowserAuthConfiguration,
} from "../backend/runtime.ts";
import { type AdapterErrorLike, describeAdapterError } from "./messages.ts";

const FLOOR_LIMIT = 50;
const RANKING_LIMIT = 20;

export type CanbleRankings = {
  readonly bettors: readonly BettorRanking[];
  readonly owners: readonly OwnerRanking[];
};

const EMPTY_RANKINGS: CanbleRankings = { bettors: [], owners: [] };

/** `live` = Supabase 接続済み。`mock` = 環境変数が無いのでデザインモックのまま動かす。 */
export type CanbleMode = "live" | "mock";

export type CanbleActor = {
  readonly actorId: string;
  readonly balance: number;
  readonly handle: string;
};

export type CanbleEntry = {
  readonly card: DeclarationCard;
  readonly journals: readonly DeclarationJournal[];
  readonly myBet: MyBet | null;
};

export type CanbleReview = {
  readonly body: string;
  readonly declarationId: string;
  readonly dueAt: string;
  readonly status: "approved" | "rejected";
  readonly summary: string;
};

export type CanbleSettlement = {
  readonly outcome: "achieved" | "failed";
  readonly winningSide: BetSide;
};

export type CanbleActionResult<T = undefined> =
  | {
      readonly ok: true;
      readonly value: T;
    }
  | {
      readonly message: string;
      readonly ok: false;
    };

const failure = (message: string): CanbleActionResult<never> => ({ message, ok: false });

const fromAdapterError = (error: AdapterErrorLike): CanbleActionResult<never> =>
  failure(describeAdapterError(error));

const MOCK_ACTION = failure("Supabase に接続していないため、この操作はモックでは実行できません。");

const toActor = (actor: AuthActor): CanbleActor => ({
  actorId: actor.actorId,
  balance: actor.balance,
  handle: actor.handle,
});

const groupJournals = (
  journals: readonly DeclarationJournal[],
): ReadonlyMap<string, readonly DeclarationJournal[]> => {
  const grouped = new Map<string, DeclarationJournal[]>();

  for (const journal of journals) {
    const bucket = grouped.get(journal.declaration_id);

    if (bucket === undefined) {
      grouped.set(journal.declaration_id, [journal]);
      continue;
    }

    bucket.push(journal);
  }

  return grouped;
};

const indexBets = (bets: readonly MyBet[]): ReadonlyMap<string, MyBet> =>
  new Map(bets.map((bet) => [bet.declaration_id, bet]));

export const useCanbleSession = () => {
  // runtime は 1 セッションにつき 1 つ。環境変数が無ければ mock として起動する。
  const [bootstrap] = useState<{
    readonly mode: CanbleMode;
    readonly runtime: CanbleRuntime | null;
  }>(() => {
    const configurationResult = readBrowserAuthConfiguration(import.meta.env);

    if (!configurationResult.ok) {
      return { mode: "mock", runtime: null };
    }

    return { mode: "live", runtime: createCanbleRuntime(configurationResult.value) };
  });

  const [actor, setActor] = useState<CanbleActor | null>(null);
  const [entries, setEntries] = useState<readonly CanbleEntry[]>([]);
  const [rankings, setRankings] = useState<CanbleRankings>(EMPTY_RANKINGS);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(bootstrap.mode === "live");

  // StrictMode の二重実行で匿名ユーザーが 2 つ作られないよう、実行中の Promise を握る。
  const actorPromiseRef = useRef<ReturnType<CanbleRuntime["auth"]["ensureAnonymousActor"]> | null>(
    null,
  );

  const loadFloor = useCallback(
    async (runtime: CanbleRuntime): Promise<CanbleActionResult<readonly CanbleEntry[]>> => {
      const cardsResult = await runtime.declarations.listFloorDeclarationCards({
        limit: FLOOR_LIMIT,
      });

      if (!cardsResult.ok) {
        return fromAdapterError(cardsResult.error);
      }

      const cards = cardsResult.value;
      const [betsResult, journalsResult] = await Promise.all([
        runtime.betting.listMyBets(),
        runtime.journals.listJournalsByDeclarations({
          declarationIds: cards.map((card) => card.id),
        }),
      ]);

      if (!betsResult.ok) {
        return fromAdapterError(betsResult.error);
      }

      if (!journalsResult.ok) {
        return fromAdapterError(journalsResult.error);
      }

      const betsByDeclaration = indexBets(betsResult.value);
      const journalsByDeclaration = groupJournals(journalsResult.value);

      return {
        ok: true,
        value: cards.map((card) => ({
          card,
          journals: journalsByDeclaration.get(card.id) ?? [],
          myBet: betsByDeclaration.get(card.id) ?? null,
        })),
      };
    },
    [],
  );

  // 順位は決済済みの集計なので、賭場より更新頻度が低い。
  // ここで失敗しても賭場は表示できるべきなので、エラーは握らず空のまま返す。
  const loadRankings = useCallback(
    async (runtime: CanbleRuntime): Promise<CanbleActionResult<CanbleRankings>> => {
      const [bettorsResult, ownersResult] = await Promise.all([
        runtime.rankings.listBettorRankings({ limit: RANKING_LIMIT }),
        runtime.rankings.listOwnerRankings({ limit: RANKING_LIMIT }),
      ]);

      if (!bettorsResult.ok) {
        return fromAdapterError(bettorsResult.error);
      }

      if (!ownersResult.ok) {
        return fromAdapterError(ownersResult.error);
      }

      return {
        ok: true,
        value: { bettors: bettorsResult.value, owners: ownersResult.value },
      };
    },
    [],
  );

  const refresh = useCallback(async (): Promise<CanbleActionResult> => {
    const runtime = bootstrap.runtime;

    if (runtime === null) {
      return MOCK_ACTION;
    }

    const [floorResult, rankingsResult] = await Promise.all([
      loadFloor(runtime),
      loadRankings(runtime),
    ]);

    if (!floorResult.ok) {
      setError(floorResult.message);
      return floorResult;
    }

    setEntries(floorResult.value);

    if (rankingsResult.ok) {
      setRankings(rankingsResult.value);
    }

    setError(null);
    return { ok: true, value: undefined };
  }, [bootstrap, loadFloor, loadRankings]);

  useEffect(() => {
    const runtime = bootstrap.runtime;

    if (runtime === null) {
      return;
    }

    let cancelled = false;

    const run = async () => {
      actorPromiseRef.current ??= runtime.auth.ensureAnonymousActor({
        requestId: crypto.randomUUID(),
      });

      const actorResult = await actorPromiseRef.current;

      if (cancelled) {
        return;
      }

      if (!actorResult.ok) {
        setError(describeAdapterError(actorResult.error));
        setPending(false);
        return;
      }

      setActor(toActor(actorResult.value));

      const [floorResult, rankingsResult] = await Promise.all([
        loadFloor(runtime),
        loadRankings(runtime),
      ]);

      if (cancelled) {
        return;
      }

      if (rankingsResult.ok) {
        setRankings(rankingsResult.value);
      }

      if (!floorResult.ok) {
        setError(floorResult.message);
        setPending(false);
        return;
      }

      setEntries(floorResult.value);
      setError(null);
      setPending(false);
    };

    void run();

    return () => {
      cancelled = true;
    };
  }, [bootstrap, loadFloor, loadRankings]);

  const placeBet = useCallback(
    async (input: {
      readonly amount: number;
      readonly declarationId: string;
      readonly side: BetSide;
    }): Promise<CanbleActionResult> => {
      const runtime = bootstrap.runtime;

      if (runtime === null) {
        return MOCK_ACTION;
      }

      const betResult = await runtime.betting.placeBet({
        amount: input.amount,
        declarationId: input.declarationId,
        requestId: crypto.randomUUID(),
        side: input.side,
      });

      if (!betResult.ok) {
        return fromAdapterError(betResult.error);
      }

      const placed = betResult.value;

      // place_bet は確定後のプールと残高を返すので、再取得せずそのまま反映する。
      setActor((previous) =>
        previous === null ? previous : { ...previous, balance: placed.balance },
      );
      setEntries((previous) =>
        previous.map((entry) =>
          entry.card.id === input.declarationId
            ? {
                ...entry,
                card: {
                  ...entry.card,
                  do_count: placed.doCount,
                  do_points: placed.doPoints,
                  no_count: placed.noCount,
                  no_points: placed.noPoints,
                  version: placed.version,
                },
                myBet: {
                  amount: placed.amount,
                  created_at: new Date().toISOString(),
                  declaration_id: input.declarationId,
                  side: placed.side,
                },
              }
            : entry,
        ),
      );

      return { ok: true, value: undefined };
    },
    [bootstrap],
  );

  const reviewDeclaration = useCallback(
    async (input: {
      readonly body: string;
      readonly deadlineKind: DeclarationDeadlineKind;
    }): Promise<CanbleActionResult<CanbleReview>> => {
      const runtime = bootstrap.runtime;

      if (runtime === null) {
        return MOCK_ACTION;
      }

      const reviewResult = await runtime.declarations.reviewDeclaration({
        body: input.body,
        deadlineKind: input.deadlineKind,
        requestId: crypto.randomUUID(),
      });

      if (!reviewResult.ok) {
        return fromAdapterError(reviewResult.error);
      }

      return {
        ok: true,
        value: {
          body: reviewResult.value.body,
          declarationId: reviewResult.value.declarationId,
          dueAt: reviewResult.value.dueAt,
          status: reviewResult.value.status,
          summary: reviewResult.value.review.summary,
        },
      };
    },
    [bootstrap],
  );

  const publishDeclaration = useCallback(
    async (input: { readonly declarationId: string }): Promise<CanbleActionResult> => {
      const runtime = bootstrap.runtime;

      if (runtime === null) {
        return MOCK_ACTION;
      }

      const publishResult = await runtime.declarations.publishDeclaration({
        declarationId: input.declarationId,
        requestId: crypto.randomUUID(),
      });

      if (!publishResult.ok) {
        return fromAdapterError(publishResult.error);
      }

      return await refresh();
    },
    [bootstrap, refresh],
  );

  const postJournal = useCallback(
    async (input: {
      readonly body: string;
      readonly declarationId: string;
    }): Promise<CanbleActionResult> => {
      const runtime = bootstrap.runtime;

      if (runtime === null) {
        return MOCK_ACTION;
      }

      const postResult = await runtime.journals.postJournal({
        body: input.body,
        declarationId: input.declarationId,
        requestId: crypto.randomUUID(),
      });

      if (!postResult.ok) {
        return fromAdapterError(postResult.error);
      }

      return await refresh();
    },
    [bootstrap, refresh],
  );

  const reactToJournal = useCallback(
    async (input: {
      readonly journalId: string;
      readonly reaction: JournalReactionKind;
    }): Promise<CanbleActionResult> => {
      const runtime = bootstrap.runtime;

      if (runtime === null) {
        return MOCK_ACTION;
      }

      const reactResult = await runtime.journals.reactToJournal({
        journalId: input.journalId,
        reaction: input.reaction,
        requestId: crypto.randomUUID(),
      });

      if (!reactResult.ok) {
        return fromAdapterError(reactResult.error);
      }

      return await refresh();
    },
    [bootstrap, refresh],
  );

  const submitEvidence = useCallback(
    async (input: {
      readonly contentType: EvidenceMimeType;
      readonly declarationId: string;
      readonly file: Blob;
    }): Promise<CanbleActionResult> => {
      const runtime = bootstrap.runtime;

      if (runtime === null) {
        return MOCK_ACTION;
      }

      if (actor === null) {
        return failure("セッションがありません。画面を更新してください。");
      }

      const requestId = crypto.randomUUID();
      const uploadResult = await runtime.evidence.uploadEvidenceObject({
        body: input.file,
        contentType: input.contentType,
        declarationId: input.declarationId,
        ownerId: actor.actorId,
        requestId,
      });

      if (!uploadResult.ok) {
        return fromAdapterError(uploadResult.error);
      }

      const submitResult = await runtime.evidence.submitEvidence({
        declarationId: input.declarationId,
        objectPath: uploadResult.value.objectPath,
        requestId,
      });

      if (!submitResult.ok) {
        return fromAdapterError(submitResult.error);
      }

      return await refresh();
    },
    [actor, bootstrap, refresh],
  );

  const judgeDeclaration = useCallback(
    async (input: {
      readonly declarationId: string;
    }): Promise<CanbleActionResult<CanbleSettlement>> => {
      const runtime = bootstrap.runtime;

      if (runtime === null) {
        return MOCK_ACTION;
      }

      const judgeResult = await runtime.evidence.judgeDeclaration({
        declarationId: input.declarationId,
        requestId: crypto.randomUUID(),
      });

      if (!judgeResult.ok) {
        return fromAdapterError(judgeResult.error);
      }

      await refresh();

      return {
        ok: true,
        value: {
          outcome: judgeResult.value.outcome,
          winningSide: judgeResult.value.winningSide,
        },
      };
    },
    [bootstrap, refresh],
  );

  /** 日誌スレッドを開いている間だけ realtime を張る。戻り値は解除関数。 */
  const subscribeJournals = useCallback(
    (
      declarationId: string,
      onSnapshot: (journals: readonly DeclarationJournal[]) => void,
    ): (() => void) => {
      const runtime = bootstrap.runtime;

      if (runtime === null) {
        return () => undefined;
      }

      const subscription = runtime.journalsRealtime.subscribeToDeclaration({
        declarationId,
        onSnapshot: (journals) => {
          onSnapshot(journals);
          setEntries((previous) =>
            previous.map((entry) =>
              entry.card.id === declarationId ? { ...entry, journals } : entry,
            ),
          );
        },
        onStatus: () => undefined,
      });

      return () => {
        void subscription.unsubscribe();
      };
    },
    [bootstrap],
  );

  // actions を毎レンダー作り直すと、これを deps に置いた effect が回り続ける。
  const actions = useMemo(
    () => ({
      judgeDeclaration,
      placeBet,
      postJournal,
      publishDeclaration,
      reactToJournal,
      refresh,
      reviewDeclaration,
      submitEvidence,
      subscribeJournals,
    }),
    [
      judgeDeclaration,
      placeBet,
      postJournal,
      publishDeclaration,
      reactToJournal,
      refresh,
      reviewDeclaration,
      submitEvidence,
      subscribeJournals,
    ],
  );

  return {
    actions,
    actor,
    entries,
    error,
    mode: bootstrap.mode,
    pending,
    rankings,
  };
};

export type CanbleSession = ReturnType<typeof useCanbleSession>;
