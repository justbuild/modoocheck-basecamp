CREATE TABLE `publication_responses` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`publication_id` text NOT NULL,
	`response_id` integer NOT NULL,
	`body_json` text NOT NULL,
	`submitted_at` text NOT NULL,
	`collected_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `publication_responses_pub_response_ux` ON `publication_responses` (`publication_id`,`response_id`);