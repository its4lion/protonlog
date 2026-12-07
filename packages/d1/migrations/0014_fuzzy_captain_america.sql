DROP INDEX `user_public_id_unique`;--> statement-breakpoint
ALTER TABLE `user` DROP COLUMN `public_id`;--> statement-breakpoint
ALTER TABLE `user` DROP COLUMN `avatar`;--> statement-breakpoint
ALTER TABLE `user` DROP COLUMN `display_name`;--> statement-breakpoint
ALTER TABLE `user` DROP COLUMN `use_steam_name`;--> statement-breakpoint
CREATE TABLE `migration_0014_pending_games` (`app_id` integer PRIMARY KEY NOT NULL);--> statement-breakpoint
INSERT INTO `migration_0014_pending_games` SELECT DISTINCT app_id FROM reports WHERE visibility = 'pending';--> statement-breakpoint
UPDATE reports SET visibility = 'public' WHERE visibility = 'pending';--> statement-breakpoint
INSERT INTO game_stats (app_id,total,works,tweaks,issues,blocked,unknown,latest)
SELECT p.app_id, count(r.id), coalesce(sum(r.outcome = 'works'),0), coalesce(sum(r.outcome = 'tweaks'),0), coalesce(sum(r.outcome = 'issues'),0), coalesce(sum(r.outcome = 'blocked'),0), coalesce(sum(r.outcome = 'unknown'),0), max(r.tested_at)
FROM migration_0014_pending_games p LEFT JOIN reports r ON r.app_id = p.app_id AND r.visibility = 'public' GROUP BY p.app_id
ON CONFLICT(app_id) DO UPDATE SET total=excluded.total,works=excluded.works,tweaks=excluded.tweaks,issues=excluded.issues,blocked=excluded.blocked,unknown=excluded.unknown,latest=excluded.latest;--> statement-breakpoint
INSERT INTO rating_stats (app_id,total,works,tweaks,issues,blocked,unknown,next_expiry)
SELECT p.app_id, count(r.id), coalesce(sum(r.outcome = 'works'),0), coalesce(sum(r.outcome = 'tweaks'),0), coalesce(sum(r.outcome = 'issues'),0), coalesce(sum(r.outcome = 'blocked'),0), coalesce(sum(r.outcome = 'unknown'),0), min(r.tested_at) + 31536000000
FROM migration_0014_pending_games p LEFT JOIN (SELECT id,app_id,outcome,tested_at,row_number() OVER (PARTITION BY app_id,source,CASE WHEN source = 'community' THEN author_id ELSE id END,CASE WHEN source = 'community' THEN platform ELSE '' END ORDER BY tested_at DESC,updated_at DESC,id DESC) AS rn FROM reports WHERE visibility='public' AND tested_at > unixepoch()*1000 - 31536000000) r ON r.app_id=p.app_id AND r.rn=1 GROUP BY p.app_id
ON CONFLICT(app_id) DO UPDATE SET total=excluded.total,works=excluded.works,tweaks=excluded.tweaks,issues=excluded.issues,blocked=excluded.blocked,unknown=excluded.unknown,next_expiry=excluded.next_expiry;--> statement-breakpoint
INSERT INTO community_rating_stats (app_id,total,works,tweaks,issues,blocked,unknown,report_count,has_history,latest,next_expiry)
SELECT p.app_id, coalesce(sum(r.rn=1 AND r.tested_at > unixepoch()*1000 - 31536000000),0), coalesce(sum(r.rn=1 AND r.tested_at > unixepoch()*1000 - 31536000000 AND r.outcome='works'),0), coalesce(sum(r.rn=1 AND r.tested_at > unixepoch()*1000 - 31536000000 AND r.outcome='tweaks'),0), coalesce(sum(r.rn=1 AND r.tested_at > unixepoch()*1000 - 31536000000 AND r.outcome='issues'),0), coalesce(sum(r.rn=1 AND r.tested_at > unixepoch()*1000 - 31536000000 AND r.outcome='blocked'),0), coalesce(sum(r.rn=1 AND r.tested_at > unixepoch()*1000 - 31536000000 AND r.outcome='unknown'),0), count(r.tested_at), coalesce(max(r.outcome != 'unknown'),0), max(r.tested_at), min(CASE WHEN r.rn=1 AND r.tested_at > unixepoch()*1000 - 31536000000 THEN r.tested_at+31536000000 END)
FROM migration_0014_pending_games p LEFT JOIN (SELECT app_id,tested_at,outcome,row_number() OVER (PARTITION BY app_id,author_id,platform ORDER BY tested_at DESC,updated_at DESC,id DESC) AS rn FROM reports WHERE source='community' AND visibility='public') r ON r.app_id=p.app_id GROUP BY p.app_id
ON CONFLICT(app_id) DO UPDATE SET total=excluded.total,works=excluded.works,tweaks=excluded.tweaks,issues=excluded.issues,blocked=excluded.blocked,unknown=excluded.unknown,report_count=excluded.report_count,has_history=excluded.has_history,latest=excluded.latest,next_expiry=excluded.next_expiry;--> statement-breakpoint
DROP TABLE migration_0014_pending_games;
