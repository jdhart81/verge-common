CREATE TABLE `post_thanks` (
  `workspace_id` text NOT NULL,
  `post_id` text NOT NULL,
  `user_id` text NOT NULL,
  `created_at` integer NOT NULL,
  PRIMARY KEY(`post_id`, `user_id`)
);
--> statement-breakpoint
CREATE INDEX `post_thanks_user` ON `post_thanks` (`user_id`);
--> statement-breakpoint
CREATE INDEX `post_thanks_workspace` ON `post_thanks` (`workspace_id`);
--> statement-breakpoint
CREATE TRIGGER `post_thanks_workspace_removed` AFTER DELETE ON `workspaces`
BEGIN
  DELETE FROM post_thanks WHERE workspace_id = OLD.id;
END;
