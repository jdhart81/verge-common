CREATE TABLE `land_marks` (
  `id` text PRIMARY KEY NOT NULL,
  `user_id` text NOT NULL,
  `version` integer NOT NULL,
  `content` text,
  `updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `land_marks_user` ON `land_marks` (`user_id`, `updated_at`);
