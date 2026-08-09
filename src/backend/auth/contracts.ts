import { z } from "zod";

export const AUTH_CONFIG_INVALID_MARKER = "auth_config_invalid";
export const AUTH_CONFIG_MISSING_MARKER = "auth_config_missing";

const uuidSchema = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
const nullableUuidSchema = uuidSchema.nullable();
const nullableIntegerSchema = z.number().int().nullable();

const authConfigurationSchema = z.object({
  VITE_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  VITE_SUPABASE_URL: z.string().url(),
});

export type AuthConfiguration = {
  readonly publishableKey: string;
  readonly supabaseUrl: string;
};

/**
 * Node の `process.env` とブラウザの `import.meta.env` の両方を受けられる最小の形。
 * `NodeJS.ProcessEnv` に固定すると `import.meta.env` (boolean を含む) を渡せない。
 */
export type EnvironmentSource = Readonly<Record<string, string | undefined>>;

export type AuthConfigurationError =
  | {
      readonly kind: typeof AUTH_CONFIG_MISSING_MARKER;
      readonly missingKeys: readonly string[];
    }
  | {
      readonly issues: readonly string[];
      readonly kind: typeof AUTH_CONFIG_INVALID_MARKER;
    };

export type AuthSessionSnapshot = {
  readonly accessToken: string;
  readonly refreshToken: string;
};

export type AuthActor = {
  readonly actorId: string;
  readonly balance: number;
  readonly bootstrapCode: "already_bootstrapped" | "bootstrapped";
  readonly handle: string;
  readonly profileId: string;
  readonly session: AuthSessionSnapshot;
};

export type AuthResult<T, E> =
  | {
      readonly ok: true;
      readonly value: T;
    }
  | {
      readonly error: E;
      readonly ok: false;
    };

export const bootstrapPointsResponseSchema = z.discriminatedUnion("ok", [
  z.object({
    ok: z.literal(true),
    code: z.enum(["bootstrapped", "already_bootstrapped"]),
    requestId: uuidSchema,
    actorId: uuidSchema,
    profileId: uuidSchema,
    accountId: uuidSchema,
    transactionId: nullableUuidSchema,
    balance: z.number().int(),
    grantedPoints: z.number().int(),
    houseBalance: z.number().int(),
  }),
  z.object({
    ok: z.literal(false),
    code: z.enum([
      "idempotency_conflict",
      "invalid_request",
      "not_anonymous",
      "treasury_exhausted",
      "unauthenticated",
    ]),
    requestId: nullableUuidSchema,
    actorId: nullableUuidSchema,
    profileId: nullableUuidSchema,
    accountId: nullableUuidSchema,
    transactionId: nullableUuidSchema,
    balance: nullableIntegerSchema,
    grantedPoints: z.number().int(),
    houseBalance: nullableIntegerSchema,
  }),
]);

export const getMyProfileResponseSchema = z.discriminatedUnion("ok", [
  z.object({
    ok: z.literal(true),
    code: z.literal("profile_loaded"),
    actorId: uuidSchema,
    profileId: uuidSchema,
    handle: z.string().min(1),
    balance: z.number().int(),
    createdAt: z.string().min(1),
  }),
  z.object({
    ok: z.literal(false),
    code: z.literal("unauthenticated"),
    actorId: nullableUuidSchema,
    profileId: nullableUuidSchema,
    handle: z.null(),
    balance: nullableIntegerSchema,
    createdAt: z.null(),
  }),
]);

export const updateMyProfileHandleResponseSchema = z.discriminatedUnion("ok", [
  z.object({
    ok: z.literal(true),
    code: z.literal("handle_updated"),
    actorId: uuidSchema,
    profileId: uuidSchema,
    handle: z.string().min(1),
    balance: z.number().int(),
  }),
  z.object({
    ok: z.literal(false),
    code: z.enum(["handle_taken", "invalid_handle", "unauthenticated"]),
    actorId: nullableUuidSchema,
    profileId: nullableUuidSchema,
    handle: z.string().min(1).nullable(),
    balance: nullableIntegerSchema,
  }),
]);

export type BootstrapPointsResponse = z.infer<typeof bootstrapPointsResponseSchema>;
export type GetMyProfileResponse = z.infer<typeof getMyProfileResponseSchema>;
export type UpdateMyProfileHandleResponse = z.infer<typeof updateMyProfileHandleResponseSchema>;

export const readAuthConfiguration = (
  env: EnvironmentSource,
): AuthResult<AuthConfiguration, AuthConfigurationError> => {
  const missingKeys = ["VITE_SUPABASE_URL", "VITE_SUPABASE_PUBLISHABLE_KEY"].filter(
    (key) => env[key] === undefined || env[key] === "",
  );

  if (missingKeys.length > 0) {
    return {
      ok: false,
      error: {
        kind: AUTH_CONFIG_MISSING_MARKER,
        missingKeys,
      },
    };
  }

  const parsedEnvironment = authConfigurationSchema.safeParse(env);

  if (!parsedEnvironment.success) {
    return {
      ok: false,
      error: {
        kind: AUTH_CONFIG_INVALID_MARKER,
        issues: parsedEnvironment.error.issues.map((issue) => issue.message),
      },
    };
  }

  return {
    ok: true,
    value: {
      supabaseUrl: parsedEnvironment.data.VITE_SUPABASE_URL,
      publishableKey: parsedEnvironment.data.VITE_SUPABASE_PUBLISHABLE_KEY,
    },
  };
};
