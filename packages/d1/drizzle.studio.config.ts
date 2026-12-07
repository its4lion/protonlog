import { readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "drizzle-kit";

const packageDir = dirname(fileURLToPath(import.meta.url));
const localDir = resolve(packageDir, "../../apps/worker/.wrangler/state/v3/d1/miniflare-D1DatabaseObject");
const candidates = process.env.PROTONLOG_STUDIO_DB
  ? [resolve(process.env.PROTONLOG_STUDIO_DB)]
  : (() => {
      try {
        return readdirSync(localDir).filter((name) => name.endsWith(".sqlite") && name !== "metadata.sqlite").map((name) => resolve(localDir, name));
      } catch {
        return [];
      }
    })();

if (candidates.length !== 1) {
  throw new Error("Could not identify one local D1 database. Run bun run db:migrate first, or set PROTONLOG_STUDIO_DB to its SQLite file.");
}

export default defineConfig({
  dialect: "sqlite",
  schema: resolve(packageDir, "src/schema.ts"),
  dbCredentials: { url: candidates[0] },
});
