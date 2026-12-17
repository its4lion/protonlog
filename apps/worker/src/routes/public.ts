import { OpenAPIHandler } from "@orpc/openapi/fetch";
import { OpenAPIReferencePlugin } from "@orpc/openapi/plugins";
import { ORPCError, os } from "@orpc/server";
import { outcomes, platforms, runners, steamAppId } from "@protonlog/catalog";
import { ZodToJsonSchemaConverter } from "@orpc/zod/zod4";
import { reportPageSize } from "@protonlog/contracts";
import { Hono } from "hono";
import { z } from "zod";
import type { App, Env } from "../env";
import { game, reportExport, reportList } from "../services/catalog";

const api = os.$context<{ env: Env }>();
const gameId = z.string().regex(/^\d{1,10}$/).refine((value) => steamAppId(value) !== undefined, "Invalid Steam App ID");
const page = z.coerce.number().int().positive().max(10000).optional();
const gameSchema = z.object({
  app_id: z.number(), title: z.string(), description: z.string().nullable(), image_url: z.string().nullable(),
  genres: z.string(), native_linux: z.number().nullable(), anti_cheat: z.number().nullable(),
  deck_status: z.string().nullable(), release_date: z.string().nullable(), metadata_at: z.number().nullable(),
  created_at: z.number(), reportCount: z.number(), latestReport: z.number().nullable(), tier: z.string(),
  score: z.number(), confidence: z.string(), confidenceScore: z.number(), trendingTier: z.string(),
  trend: z.string(), recent: z.number(), devices: z.number(), sources: z.number(),
});
const summarySchema = z.object({ app_id: z.number(), total: z.number(), works: z.number(), tweaks: z.number(), issues: z.number(), blocked: z.number(), unknown: z.number(), latest: z.number().nullable() }).nullable();
const reportFilters = z.object({
  id: gameId, page,
  device: z.enum(Object.keys(platforms) as [keyof typeof platforms, ...(keyof typeof platforms)[]]).optional(),
  runner: z.enum(Object.keys(runners) as [keyof typeof runners, ...(keyof typeof runners)[]]).optional(),
  outcome: z.enum(Object.keys(outcomes) as [keyof typeof outcomes, ...(keyof typeof outcomes)[]]).optional(),
  origin: z.enum(["protondb", "community"]).optional(),
  sort: z.enum(["newest", "oldest"]).optional(),
});
const exportSchema = z.object({
  id: z.string(), short_id: z.string().nullable(), app_id: z.number(), title: z.string(), source: z.string(),
  tested_at: z.number(), platform: z.string(), runner: z.string(), outcome: z.string(),
  proton_version: z.string().nullable(), game_version: z.string().nullable(), distro: z.string().nullable(),
  cpu: z.string().nullable(), gpu: z.string().nullable(), ram: z.string().nullable(), notes: z.string().nullable(),
  launch_options: z.string().nullable(), fps: z.number().nullable(), details: z.string().nullable(),
});
const exportCursor = z.string().regex(/^\d{1,16}_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i).optional();
const router = {
  game: api
    .route({ method: "GET", path: "/games/{id}", summary: "Get a game and compatibility summary" })
    .input(z.object({ id: gameId }))
    .output(z.object({ game: gameSchema, summary: summarySchema }))
    .handler(async ({ input, context }) => {
      const appId = steamAppId(input.id);
      if (!appId) throw new ORPCError("BAD_REQUEST", { message: "Invalid Steam App ID." });
      const result = await game(context.env.DB, appId);
      if (!result) throw new ORPCError("NOT_FOUND", { message: "Game not found." });
      return result;
    }),
  gameReports: api
    .route({ method: "GET", path: "/games/{id}/reports", summary: "List published reports for a game" })
    .input(reportFilters)
    .output(z.object({
      items: z.array(z.object({
        id: z.string(), short_id: z.string().nullable(), app_id: z.number(), tested_at: z.number(), source: z.string(), platform: z.string(), runner: z.string(), outcome: z.string(),
        proton_version: z.string().nullable(), game_version: z.string().nullable(), distro: z.string().nullable(), cpu: z.string().nullable(), gpu: z.string().nullable(), ram: z.string().nullable(), notes: z.string().nullable(), launch_options: z.string().nullable(), fps: z.number().nullable(), details: z.string().nullable(),
      })),
      counts: z.array(z.object({ outcome: z.string(), total: z.number() })),
      page: z.number(), hasNext: z.boolean(),
    }))
    .handler(async ({ input, context }) => {
      const { id, ...filters } = input;
      const appId = steamAppId(id);
      if (!appId) throw new ORPCError("BAD_REQUEST", { message: "Invalid Steam App ID." });
      if (!(await game(context.env.DB, appId))) throw new ORPCError("NOT_FOUND", { message: "Game not found." });
      const result = await reportList(context.env.DB, appId, Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== undefined).map(([key, value]) => [key, String(value)])));
      const currentPage = input.page ?? 1;
      // The public API intentionally omits contributor identity so this feed
      // cannot be joined with the author-free bulk export.
      const items = result.items.map((item) => ({
        id: item.id,
        short_id: item.short_id,
        app_id: item.app_id,
        tested_at: item.tested_at,
        source: item.source,
        platform: item.platform,
        runner: item.runner,
        outcome: item.outcome,
        proton_version: item.proton_version,
        game_version: item.game_version,
        distro: item.distro,
        cpu: item.cpu,
        gpu: item.gpu,
        ram: item.ram,
        notes: item.notes,
        launch_options: item.launch_options,
        fps: item.fps,
        details: item.details,
      }));
      return { items, counts: result.counts, page: currentPage, hasNext: currentPage * reportPageSize < result.counts.reduce((sum, item) => sum + item.total, 0) };
    }),
  exportReports: api
    .route({ method: "GET", path: "/reports", summary: "Export published reports" })
    .input(z.object({ after: exportCursor, limit: z.coerce.number().int().min(1).max(1000).default(250) }))
    .output(z.object({ items: z.array(exportSchema), nextCursor: z.string().nullable() }))
    .handler(async ({ input, context }) => {
      try {
        return await reportExport(context.env.DB, input.after, input.limit);
      } catch (error) {
        if (error instanceof RangeError) throw new ORPCError("BAD_REQUEST", { message: "Invalid cursor." });
        throw error;
      }
    }),
};
const publicAPI = new OpenAPIHandler(router, {
  plugins: [
    new OpenAPIReferencePlugin({
      specPath: "/openapi.json",
      docsPath: "/docs",
      schemaConverters: [new ZodToJsonSchemaConverter()],
      specGenerateOptions: { info: { title: "ProtonLog API", version: "1.0.0", description: "Public read API. Published report data is made available under the Open Database License 1.0; rights in individual report contents are made available under the Database Contents License 1.0. See /about#data-license. Report responses intentionally omit contributor identity. Requests share a public API limit of approximately 60 requests per 60 seconds per IP and Cloudflare location, separate from the website API. Exceeding the limit returns HTTP 429. Public game data may be cached for up to 60 seconds." } },
    }),
  ],
});

export const publicRoutes = new Hono<App>();

publicRoutes.all("/api/v1/*", async (c) => {
  const result = await publicAPI.handle(c.req.raw, { prefix: "/api/v1", context: { env: c.env } });
  return result.matched ? result.response : c.json({ error: "Endpoint not found." }, 404);
});
