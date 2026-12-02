CREATE TABLE `postcards` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`request_key` text NOT NULL,
	`message` text NOT NULL,
	`author` text NOT NULL,
	`landscape` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `postcards_request_key_unique` ON `postcards` (`request_key`);