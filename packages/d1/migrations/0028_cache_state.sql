CREATE TABLE `cache_state` (
	`key` text PRIMARY KEY NOT NULL,
	`value` integer NOT NULL
);
--> statement-breakpoint
INSERT INTO `cache_state` (`key`, `value`) VALUES ('content', 0);
