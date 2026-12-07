import type { Context } from "hono";
import type { App } from "../env";

export const body = async (c: Context<App>) => {
  const value = await c.req.json().catch(() => ({}));
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
};
