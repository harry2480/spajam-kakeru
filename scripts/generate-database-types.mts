import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const databaseTypesPath = resolve("src/backend/database.types.ts");

const generatedTypes = execFileSync(
  "pnpm",
  ["exec", "supabase", "gen", "types", "typescript", "--local", "--schema", "public"],
  {
    encoding: "utf8",
  },
);

mkdirSync(dirname(databaseTypesPath), { recursive: true });
writeFileSync(databaseTypesPath, generatedTypes, "utf8");

execFileSync("pnpm", ["exec", "biome", "format", "--write", databaseTypesPath], {
  stdio: "inherit",
});
