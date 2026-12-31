CREATE TABLE `chiraura_images` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`public_id` text NOT NULL,
	`post_id` integer NOT NULL,
	`r2_key` text NOT NULL,
	`width` integer NOT NULL,
	`height` integer NOT NULL,
	`bytes` integer NOT NULL,
	`alt` text,
	`position` integer NOT NULL,
	FOREIGN KEY (`post_id`) REFERENCES `chiraura_posts`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `chiraura_images_public_id_unique` ON `chiraura_images` (`public_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `chiraura_images_r2_key_unique` ON `chiraura_images` (`r2_key`);--> statement-breakpoint
CREATE INDEX `chiraura_images_post_idx` ON `chiraura_images` (`post_id`);--> statement-breakpoint
CREATE TABLE `chiraura_posts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`public_id` text NOT NULL,
	`body` text NOT NULL,
	`visibility` text DEFAULT 'public' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `chiraura_posts_public_id_unique` ON `chiraura_posts` (`public_id`);--> statement-breakpoint
CREATE INDEX `chiraura_posts_feed_idx` ON `chiraura_posts` (`visibility`,`created_at`,`public_id`);--> statement-breakpoint
CREATE INDEX `chiraura_posts_created_idx` ON `chiraura_posts` (`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `chiraura_posts_deleted_idx` ON `chiraura_posts` (`deleted_at`);