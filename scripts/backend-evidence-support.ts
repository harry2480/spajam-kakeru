import { execFileSync } from "node:child_process";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import type { AuthConfiguration } from "../src/backend/auth/index.ts";
import type { Database } from "../src/backend/database.types.ts";

const supabaseStatusEnvSchema = z.object({
  API_URL: z.string().url(),
  PUBLISHABLE_KEY: z.string().min(1),
  SERVICE_ROLE_KEY: z.string().min(1),
});

const backendEvidenceConfigurationSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  VITE_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  VITE_SUPABASE_URL: z.string().url(),
});

export type BackendEvidenceConfiguration = AuthConfiguration & {
  readonly serviceRoleKey: string;
};

const parseSupabaseStatusEnv = (): Record<string, string> => {
  const raw = execFileSync("pnpm", ["exec", "supabase", "status", "-o", "env"], {
    encoding: "utf8",
  });

  return raw
    .trim()
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.includes("="))
    .reduce<Record<string, string>>((accumulator, line) => {
      const separatorIndex = line.indexOf("=");
      const key = line.slice(0, separatorIndex);
      const value = line.slice(separatorIndex + 1).replace(/^"|"$/g, "");
      accumulator[key] = value;
      return accumulator;
    }, {});
};

export const readBackendEvidenceConfiguration = (
  env: NodeJS.ProcessEnv & {
    readonly SUPABASE_SERVICE_ROLE_KEY?: string;
    readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
    readonly VITE_SUPABASE_URL?: string;
  } = process.env,
): BackendEvidenceConfiguration => {
  const statusEnv = supabaseStatusEnvSchema.parse(parseSupabaseStatusEnv());
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;
  const publishableKey = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  const supabaseUrl = env.VITE_SUPABASE_URL;
  const parsedConfiguration = backendEvidenceConfigurationSchema.parse({
    SUPABASE_SERVICE_ROLE_KEY: serviceRoleKey ?? statusEnv.SERVICE_ROLE_KEY,
    VITE_SUPABASE_PUBLISHABLE_KEY: publishableKey ?? statusEnv.PUBLISHABLE_KEY,
    VITE_SUPABASE_URL: supabaseUrl ?? statusEnv.API_URL,
  });

  return {
    publishableKey: parsedConfiguration.VITE_SUPABASE_PUBLISHABLE_KEY,
    serviceRoleKey: parsedConfiguration.SUPABASE_SERVICE_ROLE_KEY,
    supabaseUrl: parsedConfiguration.VITE_SUPABASE_URL,
  };
};

export const createServiceRoleClient = (
  configuration: BackendEvidenceConfiguration,
): SupabaseClient<Database> =>
  createClient<Database>(configuration.supabaseUrl, configuration.serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

export const createImageBytes = (): Uint8Array =>
  Uint8Array.from([255, 216, 255, 224, 0, 16, 74, 70, 73, 70, 0, 1, 255, 217]);

export const createTextBytes = (): Uint8Array => new TextEncoder().encode("not-an-image");

export const createOversizedBytes = (): Uint8Array => new Uint8Array(11 * 1024 * 1024);

export const ensure = (condition: boolean, message: string): void => {
  if (!condition) {
    throw new Error(message);
  }
};

export const readUserBalance = async (client: SupabaseClient<Database>): Promise<number> => {
  const { data, error } = await client.rpc("get_my_profile");

  if (error !== null) {
    throw new Error(error.message);
  }

  const parsed = z
    .object({
      ok: z.literal(true),
      balance: z.number().int(),
    })
    .parse(data);

  return parsed.balance;
};

export const updateDeclarationDueAt = async (input: {
  readonly declarationId: string;
  readonly dueAtIso: string;
  readonly serviceClient: SupabaseClient<Database>;
}): Promise<void> => {
  const updateResult = await input.serviceClient
    .from("declarations")
    .update({ due_at: input.dueAtIso })
    .eq("id", input.declarationId);

  if (updateResult.error !== null) {
    throw new Error(updateResult.error.message);
  }
};
