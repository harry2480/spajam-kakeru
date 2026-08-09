import type {
  RealtimeChannel,
  RealtimePostgresChangesPayload,
  SupabaseClient,
} from "@supabase/supabase-js";

import type { Database } from "../database.types.ts";
import { type JournalsResult, parsePayload, transportFailure } from "./adapter-support.ts";
import { type DeclarationJournal, declarationJournalSchema } from "./contracts.ts";
import type { JournalsTransportError } from "./transport.ts";

const declarationJournalListSchema = declarationJournalSchema.array();

type RealtimeStatus = "CHANNEL_ERROR" | "CLOSED" | "SUBSCRIBED" | "TIMED_OUT";

type PostgresChangesFilter = {
  readonly event: "*";
  readonly filter?: string;
  readonly schema: "public";
  readonly table: "journal_reaction_stats" | "journals";
};

type JournalsRealtimeChannel = {
  readonly on: (
    event: "postgres_changes",
    filter: PostgresChangesFilter,
    callback: (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => void,
  ) => JournalsRealtimeChannel;
  readonly subscribe: (callback: (status: RealtimeStatus) => void) => JournalsRealtimeChannel;
  readonly unsubscribe: () => Promise<string>;
};

type JournalsRealtimeTransport = {
  readonly listByDeclaration: (input: {
    readonly declarationId: string;
  }) => Promise<{ readonly data: unknown; readonly error: JournalsTransportError | null }>;
  readonly openChannel: (channelName: string) => JournalsRealtimeChannel;
  readonly removeChannel: (channel: JournalsRealtimeChannel) => Promise<string>;
};

const parseDeclarationJournalList = (raw: unknown): JournalsResult<readonly DeclarationJournal[]> =>
  parsePayload("list_declaration_journals", raw, declarationJournalListSchema);

const readString = (value: unknown): string | null => (typeof value === "string" ? value : null);
const readNumber = (value: unknown): number | null => (typeof value === "number" ? value : null);

type ErrorMetadata = {
  readonly code?: unknown;
  readonly name?: unknown;
  readonly status?: unknown;
};

const isErrorMetadata = (value: unknown): value is ErrorMetadata =>
  typeof value === "object" && value !== null;

const toTransportError = (
  error: { readonly message: string } | null,
): JournalsTransportError | null => {
  if (error === null) return null;
  const metadata: ErrorMetadata = isErrorMetadata(error) ? error : {};
  return {
    code: readString(metadata.code),
    message: error.message,
    name: readString(metadata.name),
    status: readNumber(metadata.status),
  };
};

const compareSnapshots = (
  before: readonly DeclarationJournal[],
  after: readonly DeclarationJournal[],
): boolean =>
  before.length === after.length &&
  before.every(
    (entry, index) => entry.id === after[index]?.id && entry.version === after[index]?.version,
  );

type JournalIdCarrier = {
  readonly journal_id?: unknown;
};

const isJournalIdCarrier = (value: unknown): value is JournalIdCarrier =>
  typeof value === "object" && value !== null;

const readJournalIdFromRecord = (value: unknown): string | null => {
  if (!isJournalIdCarrier(value) || !Object.hasOwn(value, "journal_id")) {
    return null;
  }

  const journalId = value.journal_id;
  return typeof journalId === "string" ? journalId : null;
};

const readPayloadJournalId = (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
  const nextId = readJournalIdFromRecord(payload.new);
  const previousId = readJournalIdFromRecord(payload.old);
  return nextId ?? previousId;
};

export const createSupabaseJournalsRealtimeTransport = (
  client: SupabaseClient<Database>,
): JournalsRealtimeTransport => ({
  async listByDeclaration(input) {
    const { data, error } = await client
      .from("declaration_journals")
      .select(
        "id, declaration_id, owner_handle, body, created_at, journal_date_jst, declaration_status, version, cheer_count, doubt_count, free_count, trust_count, caller_reaction",
      )
      .eq("declaration_id", input.declarationId)
      .order("created_at", { ascending: false });
    return { data, error: toTransportError(error) };
  },
  openChannel(channelName) {
    const rawChannel = client.channel(channelName);
    const wrapper: JournalsRealtimeChannel = {
      on(event, filter, callback) {
        rawChannel.on(event, filter, callback);
        return wrapper;
      },
      subscribe(callback) {
        rawChannel.subscribe((status) => {
          callback(status);
        });
        return wrapper;
      },
      async unsubscribe() {
        return await rawChannel.unsubscribe();
      },
    };

    channelRegistry.set(wrapper, rawChannel);
    return wrapper;
  },
  async removeChannel(channel) {
    const rawChannel = channelRegistry.get(channel);
    if (rawChannel === undefined) {
      return "error";
    }
    return await client.removeChannel(rawChannel);
  },
});

const channelRegistry = new WeakMap<JournalsRealtimeChannel, RealtimeChannel>();

export const createJournalsRealtimeAdapter = (transport: JournalsRealtimeTransport) => ({
  subscribeToDeclaration(input: {
    readonly declarationId: string;
    readonly onSnapshot: (entries: readonly DeclarationJournal[]) => void;
    readonly onStatus: (status: RealtimeStatus) => void;
  }) {
    let latestSnapshot: readonly DeclarationJournal[] = [];

    const emitLatest = async () => {
      const snapshotResult = await transport.listByDeclaration({
        declarationId: input.declarationId,
      });
      if (snapshotResult.error !== null) {
        return transportFailure("list_declaration_journals", snapshotResult.error.message);
      }
      const parsedSnapshot = parseDeclarationJournalList(snapshotResult.data);
      if (!parsedSnapshot.ok) return parsedSnapshot;
      if (!compareSnapshots(latestSnapshot, parsedSnapshot.value)) {
        latestSnapshot = parsedSnapshot.value;
        input.onSnapshot(parsedSnapshot.value);
      }
      return parsedSnapshot;
    };

    const channel = transport
      .openChannel(`journals:${input.declarationId}:${Date.now().toString()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "journals" }, () => {
        void emitLatest();
      })
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "journal_reaction_stats" },
        (payload) => {
          const journalIds = new Set(latestSnapshot.map((entry) => entry.id));
          const changedJournalId = readPayloadJournalId(payload);
          if (changedJournalId !== null && journalIds.has(changedJournalId)) {
            void emitLatest();
          }
        },
      );

    channel.subscribe((status) => {
      input.onStatus(status);
      if (status === "SUBSCRIBED") {
        void emitLatest();
      }
    });

    return {
      async refetch() {
        return await emitLatest();
      },
      async unsubscribe() {
        return await transport.removeChannel(channel);
      },
    };
  },
});
