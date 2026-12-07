CREATE TABLE `postcard_replies` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`card_id` integer NOT NULL,
	`parent_id` integer,
	`request_key` text NOT NULL,
	`message` text NOT NULL,
	`author` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`card_id`) REFERENCES `postcards`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`parent_id`) REFERENCES `postcard_replies`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `postcard_replies_request_key_unique` ON `postcard_replies` (`request_key`);--> statement-breakpoint
CREATE INDEX `replies_card_order` ON `postcard_replies` (`card_id`,`id`);