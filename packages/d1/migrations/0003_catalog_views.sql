CREATE VIEW `catalog_games` AS SELECT "games".*,
  coalesce("game_stats"."total", 0) AS report_count,
  "game_stats"."latest" AS latest_report,
  CASE
  WHEN "games"."native_linux" = 1 THEN 'native'
  WHEN coalesce("game_stats"."total" - "game_stats"."unknown", 0) = 0 THEN 'unrated'
  WHEN coalesce("game_stats"."total" - "game_stats"."unknown", 0) < 3 THEN 'pending'
  WHEN "game_stats"."works" * 100 >= coalesce("game_stats"."total" - "game_stats"."unknown", 0) * 75 AND "game_stats"."blocked" = 0 THEN 'platinum'
  WHEN coalesce("game_stats"."works" + "game_stats"."tweaks", 0) * 100 >= coalesce("game_stats"."total" - "game_stats"."unknown", 0) * 75 THEN 'gold'
  WHEN coalesce("game_stats"."works" + "game_stats"."tweaks", 0) * 2 >= coalesce("game_stats"."total" - "game_stats"."unknown", 0) THEN 'silver'
  WHEN "game_stats"."blocked" * 2 <= coalesce("game_stats"."total" - "game_stats"."unknown", 0) THEN 'bronze' ELSE 'borked' END AS tier,
  "games"."title" COLLATE NOCASE AS sort_title,
  "game_stats"."total" AS sort_report_count,
  "game_stats"."works" + "game_stats"."tweaks" AS sort_recommended,
  "game_stats"."blocked" AS sort_blocked,
  instr('|native|platinum|gold|silver|bronze|borked|pending|unrated|', '|' || (CASE
  WHEN "games"."native_linux" = 1 THEN 'native'
  WHEN coalesce("game_stats"."total" - "game_stats"."unknown", 0) = 0 THEN 'unrated'
  WHEN coalesce("game_stats"."total" - "game_stats"."unknown", 0) < 3 THEN 'pending'
  WHEN "game_stats"."works" * 100 >= coalesce("game_stats"."total" - "game_stats"."unknown", 0) * 75 AND "game_stats"."blocked" = 0 THEN 'platinum'
  WHEN coalesce("game_stats"."works" + "game_stats"."tweaks", 0) * 100 >= coalesce("game_stats"."total" - "game_stats"."unknown", 0) * 75 THEN 'gold'
  WHEN coalesce("game_stats"."works" + "game_stats"."tweaks", 0) * 2 >= coalesce("game_stats"."total" - "game_stats"."unknown", 0) THEN 'silver'
  WHEN "game_stats"."blocked" * 2 <= coalesce("game_stats"."total" - "game_stats"."unknown", 0) THEN 'bronze' ELSE 'borked' END) || '|') AS sort_tier,
  coalesce("game_stats"."works" + "game_stats"."tweaks", 0) AS recommended,
  min(3, coalesce("game_stats"."works" + "game_stats"."tweaks", 0)) AS recommended_bucket,
  coalesce("game_stats"."works" + "game_stats"."tweaks", 0) * 2 > coalesce("game_stats"."total" - "game_stats"."unknown", 0) AS playable,
  ("game_stats"."issues" + "game_stats"."blocked") * 2 > coalesce("game_stats"."total" - "game_stats"."unknown", 0) AS has_issues
  FROM "games" LEFT JOIN "game_stats" ON "game_stats"."app_id" = "games"."app_id";--> statement-breakpoint
CREATE VIEW `game_genres` AS SELECT "games"."app_id" AS app_id, value AS genre FROM "games", json_each("games"."genres");