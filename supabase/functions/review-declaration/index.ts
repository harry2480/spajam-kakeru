import { createClient } from "npm:@supabase/supabase-js@2.56.1";
import { z } from "npm:zod@4.1.5";

const uuidSchema = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);

const requestSchema = z.object({
  body: z.string(),
  deadlineKind: z.string(),
  requestId: uuidSchema,
});

const createErrorResponse = (input: {
  readonly body: string | null;
  readonly code: string;
  readonly deadlineKind: string;
  readonly message: string;
}) =>
  Response.json({
    ok: false,
    code: input.code,
    message: input.message,
    declarationId: null,
    actorId: null,
    body: input.body,
    deadlineKind: input.deadlineKind,
    dueAt: null,
    status: null,
    review: null,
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

Deno.serve(async (request) => {
  if (request.method !== "POST") {
    return createErrorResponse({
      body: null,
      code: "invalid_request",
      deadlineKind: "",
      message: "Invalid review request.",
    });
  }

  let payload: unknown;

  try {
    payload = await request.json();
  } catch {
    return createErrorResponse({
      body: null,
      code: "invalid_request",
      deadlineKind: "",
      message: "Invalid review request.",
    });
  }

  const parsedRequest = requestSchema.safeParse(payload);

  if (!parsedRequest.success) {
    return createErrorResponse({
      body: null,
      code: "invalid_request",
      deadlineKind: "",
      message: "Invalid review request.",
    });
  }

  const accessToken = readBearerToken(request);

  if (accessToken === null) {
    return createErrorResponse({
      body: parsedRequest.data.body,
      code: "unauthenticated",
      deadlineKind: parsedRequest.data.deadlineKind,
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
        body: parsedRequest.data.body,
        code: "unauthenticated",
        deadlineKind: parsedRequest.data.deadlineKind,
        message: "Authentication required.",
      });
    }

    const rpcResult = await serviceClient.rpc("create_reviewed_declaration", {
      p_actor_id: userResult.data.user.id,
      p_body: parsedRequest.data.body,
      p_deadline_kind: parsedRequest.data.deadlineKind,
      p_request_id: parsedRequest.data.requestId,
    });

    if (rpcResult.error !== null) {
      console.error("review-declaration rpc failed", rpcResult.error.message);
      return createErrorResponse({
        body: parsedRequest.data.body,
        code: "internal_error",
        deadlineKind: parsedRequest.data.deadlineKind,
        message: "Review request failed.",
      });
    }

    return Response.json(rpcResult.data);
  } catch (error) {
    console.error("review-declaration unexpected failure", error);
    return createErrorResponse({
      body: parsedRequest.data.body,
      code: "internal_error",
      deadlineKind: parsedRequest.data.deadlineKind,
      message: "Review request failed.",
    });
  }
});
