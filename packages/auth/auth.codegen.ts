import type { D1Database } from "@cloudflare/workers-types";
import { authFor } from "./src/index";

export const auth = authFor({
  DB: {} as D1Database,
  BETTER_AUTH_SECRET: "schema-generation-only-not-a-real-secret",
  APP_ORIGIN: "http://localhost:8787",
});
