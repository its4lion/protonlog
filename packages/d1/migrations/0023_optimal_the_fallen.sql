ALTER TABLE `community_rating_stats` ADD `score` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `community_rating_stats` ADD `confidence` text DEFAULT 'inadequate' NOT NULL;--> statement-breakpoint
ALTER TABLE `community_rating_stats` ADD `confidence_score` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `community_rating_stats` ADD `trending_tier` text DEFAULT 'unrated' NOT NULL;--> statement-breakpoint
ALTER TABLE `community_rating_stats` ADD `trend` text DEFAULT 'unknown' NOT NULL;--> statement-breakpoint
ALTER TABLE `community_rating_stats` ADD `recent` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `community_rating_stats` ADD `devices` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `community_rating_stats` ADD `sources` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `rating_stats` ADD `score` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `rating_stats` ADD `confidence` text DEFAULT 'inadequate' NOT NULL;--> statement-breakpoint
ALTER TABLE `rating_stats` ADD `confidence_score` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `rating_stats` ADD `trending_tier` text DEFAULT 'unrated' NOT NULL;--> statement-breakpoint
ALTER TABLE `rating_stats` ADD `trend` text DEFAULT 'unknown' NOT NULL;--> statement-breakpoint
ALTER TABLE `rating_stats` ADD `recent` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `rating_stats` ADD `devices` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `rating_stats` ADD `sources` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
DROP VIEW `catalog_games`;--> statement-breakpoint
CREATE VIEW `catalog_games` AS SELECT "games".*,
  coalesce("game_stats"."total", 0) AS report_count,
  "game_stats"."latest" AS latest_report,
  CASE
  WHEN "games"."native_linux" = 1 THEN 'native'
  WHEN coalesce("rating_stats"."total" - "rating_stats"."unknown", 0) = 0 AND coalesce("game_stats"."total" - "game_stats"."unknown", 0) > 0 THEN 'outdated'
  WHEN coalesce("rating_stats"."total" - "rating_stats"."unknown", 0) = 0 THEN 'unrated'
  WHEN coalesce("rating_stats"."total" - "rating_stats"."unknown", 0) < 3 THEN 'pending'
  WHEN "rating_stats"."works" * 100 >= coalesce("rating_stats"."total" - "rating_stats"."unknown", 0) * 75 AND "rating_stats"."blocked" = 0 THEN 'platinum'
  WHEN coalesce("rating_stats"."works" + "rating_stats"."tweaks", 0) * 100 >= coalesce("rating_stats"."total" - "rating_stats"."unknown", 0) * 75 THEN 'gold'
  WHEN coalesce("rating_stats"."works" + "rating_stats"."tweaks", 0) * 2 >= coalesce("rating_stats"."total" - "rating_stats"."unknown", 0) THEN 'silver'
  WHEN "rating_stats"."blocked" * 2 <= coalesce("rating_stats"."total" - "rating_stats"."unknown", 0) THEN 'bronze' ELSE 'borked' END AS tier,
  coalesce("rating_stats"."score", 0) AS score,
  coalesce("rating_stats"."confidence", 'inadequate') AS confidence,
  coalesce("rating_stats"."confidence_score", 0) AS confidence_score,
  coalesce("rating_stats"."trending_tier", 'unrated') AS trending_tier,
  coalesce("rating_stats"."trend", 'unknown') AS trend,
  coalesce("rating_stats"."recent", 0) AS recent,
  coalesce("rating_stats"."devices", 0) AS devices,
  coalesce("rating_stats"."sources", 0) AS sources,
  "games"."title" COLLATE NOCASE AS sort_title,
  "game_stats"."total" AS sort_report_count,
  coalesce("rating_stats"."works" + "rating_stats"."tweaks", 0) AS sort_recommended,
  coalesce("rating_stats"."blocked", 0) AS sort_blocked,
  instr('|native|platinum|gold|silver|bronze|borked|pending|outdated|unrated|', '|' || (CASE
  WHEN "games"."native_linux" = 1 THEN 'native'
  WHEN coalesce("rating_stats"."total" - "rating_stats"."unknown", 0) = 0 AND coalesce("game_stats"."total" - "game_stats"."unknown", 0) > 0 THEN 'outdated'
  WHEN coalesce("rating_stats"."total" - "rating_stats"."unknown", 0) = 0 THEN 'unrated'
  WHEN coalesce("rating_stats"."total" - "rating_stats"."unknown", 0) < 3 THEN 'pending'
  WHEN "rating_stats"."works" * 100 >= coalesce("rating_stats"."total" - "rating_stats"."unknown", 0) * 75 AND "rating_stats"."blocked" = 0 THEN 'platinum'
  WHEN coalesce("rating_stats"."works" + "rating_stats"."tweaks", 0) * 100 >= coalesce("rating_stats"."total" - "rating_stats"."unknown", 0) * 75 THEN 'gold'
  WHEN coalesce("rating_stats"."works" + "rating_stats"."tweaks", 0) * 2 >= coalesce("rating_stats"."total" - "rating_stats"."unknown", 0) THEN 'silver'
  WHEN "rating_stats"."blocked" * 2 <= coalesce("rating_stats"."total" - "rating_stats"."unknown", 0) THEN 'bronze' ELSE 'borked' END) || '|') AS sort_tier,
  coalesce("rating_stats"."works" + "rating_stats"."tweaks", 0) AS recommended,
  min(3, coalesce("rating_stats"."works" + "rating_stats"."tweaks", 0)) AS recommended_bucket,
  coalesce("rating_stats"."works" + "rating_stats"."tweaks", 0) * 2 > coalesce("rating_stats"."total" - "rating_stats"."unknown", 0) AS playable,
  (coalesce("rating_stats"."issues", 0) + coalesce("rating_stats"."blocked", 0)) * 2 > coalesce("rating_stats"."total" - "rating_stats"."unknown", 0) AS has_issues
  FROM "games" LEFT JOIN "game_stats" ON "game_stats"."app_id" = "games"."app_id" LEFT JOIN "rating_stats" ON "rating_stats"."app_id" = "games"."app_id";