import { describe, expect, it } from "vitest";

import { BACKEND_CONFIG_MISSING_MARKER, readBackendSmokeConfiguration } from "./backend-smoke.mts";

describe("readBackendSmokeConfiguration", () => {
  it("returns backend_config_missing when public Supabase env is absent", () => {
    const result = readBackendSmokeConfiguration({});

    expect(result).toEqual({
      ok: false,
      error: {
        kind: BACKEND_CONFIG_MISSING_MARKER,
        missingKeys: ["VITE_SUPABASE_URL", "VITE_SUPABASE_PUBLISHABLE_KEY"],
      },
    });
  });
});
