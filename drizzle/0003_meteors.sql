CREATE TABLE `meteors` (
	`id` integer PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`name` text NOT NULL,
	`seed` integer NOT NULL,
	`tail` text NOT NULL,
	`direction` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `meteors_owner_id_unique` ON `meteors` (`owner_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `meteors_seed_unique` ON `meteors` (`seed`);