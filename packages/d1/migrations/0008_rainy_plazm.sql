CREATE TABLE `community_rating_stats` (
	`app_id` integer PRIMARY KEY NOT NULL,
	`total` integer NOT NULL,
	`works` integer NOT NULL,
	`tweaks` integer NOT NULL,
	`issues` integer NOT NULL,
	`blocked` integer NOT NULL,
	`unknown` integer NOT NULL,
	`report_count` integer NOT NULL,
	`has_history` integer NOT NULL,
	`latest` integer,
	`next_expiry` integer,
	FOREIGN KEY (`app_id`) REFERENCES `games`(`app_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `community_rating_stats_expiry_idx` ON `community_rating_stats` (`next_expiry`);
--> statement-breakpoint
INSERT INTO community_rating_stats (app_id, total, works, tweaks, issues, blocked, unknown, report_count, has_history, latest, next_expiry)
SELECT app_id,
  sum(CASE WHEN rn=1 AND tested_at > cutoff THEN 1 ELSE 0 END),
  sum(CASE WHEN rn=1 AND tested_at > cutoff AND outcome='works' THEN 1 ELSE 0 END),
  sum(CASE WHEN rn=1 AND tested_at > cutoff AND outcome='tweaks' THEN 1 ELSE 0 END),
  sum(CASE WHEN rn=1 AND tested_at > cutoff AND outcome='issues' THEN 1 ELSE 0 END),
  sum(CASE WHEN rn=1 AND tested_at > cutoff AND outcome='blocked' THEN 1 ELSE 0 END),
  sum(CASE WHEN rn=1 AND tested_at > cutoff AND outcome='unknown' THEN 1 ELSE 0 END),
  count(*), max(CASE WHEN outcome != 'unknown' THEN 1 ELSE 0 END), max(tested_at),
  min(CASE WHEN rn=1 AND tested_at > cutoff THEN tested_at + 31536000000 END)
FROM (SELECT app_id, tested_at, outcome,
  CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) - 31536000000 AS cutoff,
  row_number() OVER (PARTITION BY app_id, author_id, platform ORDER BY tested_at DESC, updated_at DESC, id DESC) AS rn
  FROM reports WHERE source='community' AND visibility='public')
GROUP BY app_id;
