CREATE TABLE `agent_official_skill_runtime` (
	`id` text PRIMARY KEY NOT NULL,
	`agent_id` text NOT NULL,
	`official_skill_id` integer NOT NULL,
	`skill_id` text NOT NULL,
	`version` text NOT NULL,
	`content_hash` text NOT NULL,
	`is_enabled` integer DEFAULT true NOT NULL,
	`last_synced_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`agent_id`) REFERENCES `agent`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`skill_id`) REFERENCES `agent_global_skill`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `agent_official_skill_runtime_identity_uq` ON `agent_official_skill_runtime` (`agent_id`,`official_skill_id`);--> statement-breakpoint
CREATE INDEX `agent_official_skill_runtime_agent_idx` ON `agent_official_skill_runtime` (`agent_id`);--> statement-breakpoint
CREATE INDEX `agent_official_skill_runtime_skill_idx` ON `agent_official_skill_runtime` (`skill_id`);