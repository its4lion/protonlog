ALTER TABLE `games` ADD `platforms_checked_at` integer;--> statement-breakpoint
CREATE INDEX `games_platforms_checked_idx` ON `games` (`platforms_checked_at`);