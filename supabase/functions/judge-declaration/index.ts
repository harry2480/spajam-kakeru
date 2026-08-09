import { createClient } from "npm:@supabase/supabase-js@2.56.1";
import { z } from "npm:zod@4.1.5";

const uuidSchema = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);

const requestSchema = z.object({
  declarationId: uuidSchema,
  requestId: uuidSchema,
});

const createErrorResponse = (input: {
  readonly code: string;
  readonly declarationId: string | null;
  readonly message: string;
}) =>
  Response.json({
    ok: false,
    code: input.code,
    declarationId: input.declarationId,
    outcome: null,
    winningSide: null,
    transactionId: null,
    topDoBettorId: null,
    topNoBettorId: null,
    settledAt: null,
    message: input.message,
  });

const readBearerToken = (request: Request): string | null => {
  const authorization = request.headers.get("authorization");

  if (authorization === null || !authorization.startsWith("Bearer ")) {
    return null;
  }

  return authorization.slice("Bearer ".length);
};

const readSupabaseEnv = () => {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (supabaseUrl === undefined || anonKey === undefined || serviceRoleKey === undefined) {
    throw new Error("Supabase Edge Function environment is incomplete");
  }

  return {
    supabaseUrl,
    anonKey,
    serviceRoleKey,
  };
};

type DeclarationRow = {
  readonly due_at: string;
  readonly owner_id: string;
  readonly status: string;
};

Deno.serve(async (request) => {
  if (request.method !== "POST") {
    return createErrorResponse({
      code: "invalid_request",
      declarationId: null,
      message: "Invalid judge request.",
    });
  }

  let payload: unknown;

  try {
    payload = await request.json();
  } catch {
    return createErrorResponse({
      code: "invalid_request",
      declarationId: null,
      message: "Invalid judge request.",
    });
  }

  const parsedRequest = requestSchema.safeParse(payload);

  if (!parsedRequest.success) {
    return createErrorResponse({
      code: "invalid_request",
      declarationId: null,
      message: "Invalid judge request.",
    });
  }

  const accessToken = readBearerToken(request);

  if (accessToken === null) {
    return createErrorResponse({
      code: "unauthenticated",
      declarationId: parsedRequest.data.declarationId,
      message: "Authentication required.",
    });
  }

  try {
    const environment = readSupabaseEnv();
    const authClient = createClient(environment.supabaseUrl, environment.anonKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
    const serviceClient = createClient(environment.supabaseUrl, environment.serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
    const userResult = await authClient.auth.getUser(accessToken);

    if (userResult.error !== null || userResult.data.user === null) {
      return createErrorResponse({
        code: "unauthenticated",
        declarationId: parsedRequest.data.declarationId,
        message: "Authentication required.",
      });
    }

    const declarationQuery = await serviceClient
      .from("declarations")
      .select("owner_id, status, due_at")
      .eq("id", parsedRequest.data.declarationId)
      .maybeSingle<DeclarationRow>();

    if (declarationQuery.error !== null) {
      console.error("judge-declaration declaration lookup failed", declarationQuery.error.message);
      return createErrorResponse({
        code: "internal_error",
        declarationId: parsedRequest.data.declarationId,
        message: "Judgement request failed.",
      });
    }

    if (declarationQuery.data === null) {
      return createErrorResponse({
        code: "declaration_not_found",
        declarationId: parsedRequest.data.declarationId,
        message: "Declaration not found.",
      });
    }

    if (declarationQuery.data.owner_id !== userResult.data.user.id) {
      return createErrorResponse({
        code: "forbidden_owner",
        declarationId: parsedRequest.data.declarationId,
        message: "Only the declaration owner may judge this declaration.",
      });
    }

    const evidenceQuery = await serviceClient
      .from("evidence_submissions")
      .select("storage_path")
      .eq("declaration_id", parsedRequest.data.declarationId)
      .maybeSingle();

    if (evidenceQuery.error !== null) {
      console.error("judge-declaration evidence lookup failed", evidenceQuery.error.message);
      return createErrorResponse({
        code: "internal_error",
        declarationId: parsedRequest.data.declarationId,
        message: "Judgement request failed.",
      });
    }

    const dueAt = new Date(declarationQuery.data.due_at);
    const evidenceDeadline = new Date(dueAt.getTime() + 24 * 60 * 60 * 1000);
    const hasEvidence = evidenceQuery.data !== null;
    const outcome = hasEvidence
      ? "achieved"
      : Date.now() > evidenceDeadline.getTime()
        ? "failed"
        : null;

    if (outcome === null) {
      return createErrorResponse({
        code: "invalid_state",
        declarationId: parsedRequest.data.declarationId,
        message: "Declaration is not ready for judgement.",
      });
    }

    const rpcResult = await serviceClient.rpc("settle_declaration", {
      p_declaration_id: parsedRequest.data.declarationId,
      p_outcome: outcome,
      p_reason: hasEvidence ? "deterministic evidence present" : "deterministic grace-expired failure",
      p_request_id: parsedRequest.data.requestId,
    });

    if (rpcResult.error !== null) {
      console.error("judge-declaration settle rpc failed", rpcResult.error.message);
      return createErrorResponse({
        code: "internal_error",
        declarationId: parsedRequest.data.declarationId,
        message: "Judgement request failed.",
      });
    }

    return Response.json(rpcResult.data);
  } catch (error) {
    console.error("judge-declaration unexpected failure", error);
    return createErrorResponse({
      code: "internal_error",
      declarationId: parsedRequest.data.declarationId,
      message: "Judgement request failed.",
    });
  }
});
