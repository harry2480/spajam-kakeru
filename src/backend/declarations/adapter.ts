import {
  type DeclarationsAdapterError,
  type DeclarationsResult,
  parsePayload,
  publishStableCodeError,
  reviewStableCodeError,
  toMissingCard,
  transportFailure,
} from "./adapter-support.ts";
import {
  type DeclarationCard,
  type DeclarationDeadlineKind,
  declarationCardSchema,
  type PublishDeclarationResponse,
  publishDeclarationResponseSchema,
  type ReviewDeclarationResponse,
  reviewDeclarationResponseSchema,
} from "./contracts.ts";
import type { DeclarationsTransport } from "./transport.ts";

const unwrapPublishResponse = (
  payload: PublishDeclarationResponse,
): DeclarationsResult<Extract<PublishDeclarationResponse, { readonly ok: true }>> => {
  if (!payload.ok) {
    return publishStableCodeError(payload.code);
  }

  return {
    ok: true,
    value: payload,
  };
};

const unwrapReviewResponse = (
  payload: ReviewDeclarationResponse,
): DeclarationsResult<Extract<ReviewDeclarationResponse, { readonly ok: true }>> => {
  if (!payload.ok) {
    return reviewStableCodeError(payload.code);
  }

  return {
    ok: true,
    value: payload,
  };
};

const declarationCardListSchema = declarationCardSchema.array();

export const createDeclarationsAdapter = (transport: DeclarationsTransport) => ({
  async listFloorDeclarationCards(input: {
    readonly limit: number;
  }): Promise<DeclarationsResult<readonly DeclarationCard[]>> {
    const listResult = await transport.cards.listFloor({ limit: input.limit });

    if (listResult.error !== null) {
      return transportFailure("list_floor_declaration_cards", listResult.error.message);
    }

    return parsePayload(
      "list_floor_declaration_cards",
      listResult.data ?? [],
      declarationCardListSchema,
    );
  },

  async getDeclarationCard(input: {
    readonly declarationId: string;
  }): Promise<DeclarationsResult<DeclarationCard>> {
    const cardResult = await transport.cards.getById({
      declarationId: input.declarationId,
    });

    if (cardResult.error !== null) {
      return transportFailure("get_declaration_card", cardResult.error.message);
    }

    if (cardResult.data === null) {
      return toMissingCard(input.declarationId);
    }

    return parsePayload("get_declaration_card", cardResult.data, declarationCardSchema);
  },

  async publishDeclaration(input: {
    readonly declarationId: string;
    readonly requestId: string;
  }): Promise<DeclarationsResult<Extract<PublishDeclarationResponse, { readonly ok: true }>>> {
    const publishResult = await transport.mutations.publish({
      declarationId: input.declarationId,
      requestId: input.requestId,
    });

    if (publishResult.error !== null) {
      return transportFailure("publish_declaration", publishResult.error.message);
    }

    const parsedPayload = parsePayload(
      "publish_declaration",
      publishResult.data,
      publishDeclarationResponseSchema,
    );

    if (!parsedPayload.ok) {
      return parsedPayload;
    }

    return unwrapPublishResponse(parsedPayload.value);
  },

  async reviewDeclaration(input: {
    readonly body: string;
    readonly deadlineKind: DeclarationDeadlineKind | string;
    readonly requestId: string;
  }): Promise<DeclarationsResult<Extract<ReviewDeclarationResponse, { readonly ok: true }>>> {
    const reviewResult = await transport.mutations.review({
      body: input.body,
      deadlineKind: input.deadlineKind,
      requestId: input.requestId,
    });

    if (reviewResult.error !== null) {
      return transportFailure("review_declaration", reviewResult.error.message);
    }

    const parsedPayload = parsePayload(
      "review_declaration",
      reviewResult.data,
      reviewDeclarationResponseSchema,
    );

    if (!parsedPayload.ok) {
      return parsedPayload;
    }

    return unwrapReviewResponse(parsedPayload.value);
  },
});

export type { DeclarationsAdapterError };
