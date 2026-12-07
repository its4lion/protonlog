CREATE TABLE `rating_stats` (
	`app_id` integer PRIMARY KEY NOT NULL,
	`total` integer NOT NULL,
	`works` integer NOT NULL,
	`tweaks` integer NOT NULL,
	`issues` integer NOT NULL,
	`blocked` integer NOT NULL,
	`unknown` integer NOT NULL,
	`next_expiry` integer,
	FOREIGN KEY (`app_id`) REFERENCES `games`(`app_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `rating_stats_expiry_idx` ON `rating_stats` (`next_expiry`);--> statement-breakpoint
INSERT INTO rating_stats (app_id, total, works, tweaks, issues, blocked, unknown, next_expiry)
SELECT app_id, count(*), sum(outcome = 'works'), sum(outcome = 'tweaks'), sum(outcome = 'issues'), sum(outcome = 'blocked'), sum(outcome = 'unknown'), min(tested_at) + 31536000000
FROM (
  SELECT app_id, outcome, tested_at,
    row_number() OVER (PARTITION BY app_id, source, CASE WHEN source = 'community' THEN author_id ELSE id END, CASE WHEN source = 'community' THEN platform ELSE '' END ORDER BY tested_at DESC, updated_at DESC, id DESC) AS row_num
  FROM reports WHERE visibility = 'public' AND tested_at > (CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) - 31536000000)
) WHERE row_num = 1 GROUP BY app_id;--> statement-breakpoint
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
