CREATE TABLE `migration_0015_flags_backup` AS SELECT * FROM `report_flags`;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_reports` (
	`id` text PRIMARY KEY NOT NULL,
	`app_id` integer NOT NULL,
	`author_id` text,
	`source` text NOT NULL,
	`source_key` text,
	`visibility` text DEFAULT 'public' NOT NULL,
	`tested_at` integer NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`platform` text NOT NULL,
	`runner` text NOT NULL,
	`outcome` text NOT NULL,
	`proton_version` text,
	`game_version` text,
	`distro` text,
	`cpu` text,
	`gpu` text,
	`ram` text,
	`notes` text,
	`launch_options` text,
	`fps` integer,
	`details` text,
	FOREIGN KEY (`app_id`) REFERENCES `games`(`app_id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`author_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "report_source_fields" CHECK(("__new_reports"."source" = 'protondb' AND "__new_reports"."source_key" IS NOT NULL AND "__new_reports"."author_id" IS NULL) OR ("__new_reports"."source" = 'community' AND "__new_reports"."author_id" IS NOT NULL AND "__new_reports"."source_key" IS NULL))
);
--> statement-breakpoint
INSERT INTO `__new_reports`("id", "app_id", "author_id", "source", "source_key", "visibility", "tested_at", "created_at", "updated_at", "platform", "runner", "outcome", "proton_version", "game_version", "distro", "cpu", "gpu", "ram", "notes", "launch_options", "fps", "details") SELECT "id", "app_id", "author_id", "source", "source_key", "visibility", "tested_at", "created_at", "updated_at", "platform", "runner", "outcome", "proton_version", "game_version", "distro", "cpu", "gpu", "ram", "notes", "launch_options", "fps", "details" FROM `reports`;--> statement-breakpoint
DROP TABLE `reports`;--> statement-breakpoint
ALTER TABLE `__new_reports` RENAME TO `reports`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
INSERT OR IGNORE INTO `report_flags` (id,report_id,user_id,reason,detail,created_at,resolved_at) SELECT id,report_id,user_id,reason,detail,created_at,resolved_at FROM `migration_0015_flags_backup`;--> statement-breakpoint
DROP TABLE `migration_0015_flags_backup`;--> statement-breakpoint
CREATE UNIQUE INDEX `reports_source_key_unique` ON `reports` (`source_key`);--> statement-breakpoint
CREATE INDEX `reports_game_public_test_idx` ON `reports` (`app_id`,`tested_at`,`id`) WHERE "reports"."visibility" = 'public';--> statement-breakpoint
CREATE INDEX `reports_public_date_idx` ON `reports` (`tested_at`,`id`) WHERE "reports"."visibility" = 'public';--> statement-breakpoint
CREATE INDEX `reports_author_idx` ON `reports` (`author_id`,`created_at`) WHERE "reports"."author_id" IS NOT NULL;