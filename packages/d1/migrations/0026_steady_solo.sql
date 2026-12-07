CREATE TABLE `report_creations` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`app_id` integer NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `report_creations_user_idx` ON `report_creations` (`user_id`,`created_at`);--> statement-breakpoint
ALTER TABLE `user` ADD `public_author` integer DEFAULT true NOT NULL;--> statement-breakpoint
INSERT OR IGNORE INTO `report_creations` (`id`, `user_id`, `app_id`, `created_at`)
SELECT `id`, `author_id`, `app_id`, `created_at` FROM `reports`
WHERE `source` = 'community' AND `author_id` IS NOT NULL;--> statement-breakpoint
CREATE TRIGGER `report_creations_after_insert`
AFTER INSERT ON `reports`
WHEN NEW.`source` = 'community' AND NEW.`author_id` IS NOT NULL
BEGIN
  INSERT OR IGNORE INTO `report_creations` (`id`, `user_id`, `app_id`, `created_at`)
  VALUES (NEW.`id`, NEW.`author_id`, NEW.`app_id`, NEW.`created_at`);
END;--> statement-breakpoint
UPDATE `moderation_history`
SET `flags_snapshot` = (
  SELECT json_group_array(json_remove(`value`, '$.user_name', '$.user_steam_id', '$.detail'))
  FROM json_each(`moderation_history`.`flags_snapshot`)
)
WHERE `flags_snapshot` IS NOT NULL AND json_valid(`flags_snapshot`);