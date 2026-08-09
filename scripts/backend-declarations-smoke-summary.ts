export type DeclarationsSmokeSummary = {
  readonly bettor: {
    readonly actorId: string;
    readonly balance: number;
  };
  readonly duplicateActive: unknown;
  readonly invalidDeadline: unknown;
  readonly owner: {
    readonly actorId: string;
    readonly balance: number;
  };
  readonly prePublishCard: unknown;
  readonly publishedCard: unknown;
  readonly publishedDeclaration: unknown;
  readonly reviewApproved: unknown;
  readonly reviewConflict: unknown;
  readonly reviewRejected: unknown;
  readonly reviewReplay: unknown;
  readonly secondPublish: unknown;
  readonly unauthorizedPublish: unknown;
};

export const createDeclarationsSmokeSummary = (
  summary: DeclarationsSmokeSummary,
): DeclarationsSmokeSummary => summary;
