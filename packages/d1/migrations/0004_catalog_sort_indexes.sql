CREATE INDEX `games_title_nocase_idx` ON `games` ("title" COLLATE NOCASE,`title`);--> statement-breakpoint
CREATE INDEX `games_release_title_idx` ON `games` ("release_date" DESC,`title`);--> statement-breakpoint
CREATE INDEX `games_deck_title_idx` ON `games` (`deck_status`,"title" COLLATE NOCASE,`title`);