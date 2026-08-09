export { createAuthAdapter } from "./adapter.ts";
export type { AuthAdapterError } from "./adapter-support.ts";
export {
  AUTH_CONFIG_INVALID_MARKER,
  AUTH_CONFIG_MISSING_MARKER,
  type AuthActor,
  type AuthConfiguration,
  type AuthConfigurationError,
  type AuthResult,
  type AuthSessionSnapshot,
  type EnvironmentSource,
  readAuthConfiguration,
} from "./contracts.ts";
export {
  type AuthTransport,
  createSupabaseAuthClient,
  createSupabaseAuthTransport,
} from "./transport.ts";
