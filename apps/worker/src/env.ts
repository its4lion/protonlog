export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  PUBLIC_API_LIMIT: RateLimit;
  READ_LIMIT: RateLimit;
  WRITE_LIMIT: RateLimit;
  APP_ORIGIN?: string;
  BETTER_AUTH_SECRET?: string;
  STEAM_WEB_API_KEY?: string;
  CACHE_ZONE_ID?: string;
  CACHE_PURGE_TOKEN?: string;
}

export type App = {
  Bindings: Env;
  Variables: { viewer?: { preferred_device: string | null } };
};
