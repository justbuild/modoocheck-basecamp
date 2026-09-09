-- 캐시·사본 테이블이므로 재생성한다. 화면에서 다시 동기화/회수하면 복구된다.
DROP TABLE IF EXISTS `official_snapshots`;--> statement-breakpoint
CREATE TABLE `official_snapshots` (
	`owner_account` text NOT NULL,
	`key` text NOT NULL,
	`request_id` text NOT NULL,
	`data_json` text NOT NULL,
	`fetched_at` integer NOT NULL,
	PRIMARY KEY(`owner_account`, `key`)
);--> statement-breakpoint
DROP TABLE IF EXISTS `publication_responses`;--> statement-breakpoint
CREATE TABLE `publication_responses` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`owner_account` text NOT NULL,
	`publication_id` text NOT NULL,
	`response_id` integer NOT NULL,
	`body_json` text NOT NULL,
	`submitted_at` text NOT NULL,
	`collected_at` integer NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX `publication_responses_pub_response_ux` ON `publication_responses` (`publication_id`,`response_id`);--> statement-breakpoint
CREATE INDEX `publication_responses_owner_idx` ON `publication_responses` (`owner_account`,`publication_id`);