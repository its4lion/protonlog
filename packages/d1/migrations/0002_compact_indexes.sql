DROP INDEX `reports_author_idx`;--> statement-breakpoint
DROP INDEX `reports_review_idx`;--> statement-breakpoint
CREATE INDEX `reports_author_idx` ON `reports` (`author_id`,`created_at`) WHERE "reports"."author_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX `reports_review_idx` ON `reports` (`updated_at`) WHERE "reports"."visibility" = 'pending';
DROP INDEX IF EXISTS reports_export_idx;
