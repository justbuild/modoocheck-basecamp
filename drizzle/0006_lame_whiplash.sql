CREATE TABLE `api_connections` (
	`owner_account` text PRIMARY KEY NOT NULL,
	`key_prefix` text NOT NULL,
	`key_ciphertext` text NOT NULL,
	`key_iv` text NOT NULL,
	`key_tag` text NOT NULL,
	`registered_ip` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
-- Open API 전환: 옛 연결 방식의 원장 토큰과 옛 형식 조회 캐시는 더 쓸 수 없으므로 비운다.
DELETE FROM `sessions`;
--> statement-breakpoint
DELETE FROM `official_snapshots`;
