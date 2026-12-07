CREATE TABLE `moderation_history` (
	`id` text PRIMARY KEY NOT NULL,
	`actor_id` text,
	`target_user_id` text,
	`report_id` text,
	`app_id` integer,
	`action` text NOT NULL,
	`reason` text,
	`expires_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`actor_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`target_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `moderation_history_target_idx` ON `moderation_history` (`target_user_id`,`created_at`);--> statement-breakpoint
ALTER TABLE `user` ADD `reports_mute_expires_at` integer;