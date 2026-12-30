CREATE TABLE `agent_official_connector_binding` (
	`id` text PRIMARY KEY NOT NULL,
	`agent_id` text NOT NULL,
	`snapshot_id` text NOT NULL,
	`official_connector_id` integer NOT NULL,
	`mcp_server_id` text NOT NULL,
	`version` text NOT NULL,
	`is_enabled` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`agent_id`) REFERENCES `agent`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`snapshot_id`) REFERENCES `agent_official_snapshot`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`mcp_server_id`) REFERENCES `mcp_server`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `agent_official_connector_binding_identity_uq` ON `agent_official_connector_binding` (`agent_id`,`snapshot_id`,`official_connector_id`);--> statement-breakpoint
CREATE INDEX `agent_official_connector_binding_agent_idx` ON `agent_official_connector_binding` (`agent_id`);--> statement-breakpoint
CREATE INDEX `agent_official_connector_binding_snapshot_idx` ON `agent_official_connector_binding` (`snapshot_id`);--> statement-breakpoint
CREATE TABLE `agent_official_profile` (
	`agent_id` text PRIMARY KEY NOT NULL,
	`official_id` integer NOT NULL,
	`source` text DEFAULT 'official' NOT NULL,
	`current_version` text NOT NULL,
	`current_content_hash` text NOT NULL,
	`current_snapshot_id` text NOT NULL,
	`is_enabled` integer DEFAULT true NOT NULL,
	`last_checked_at` integer,
	`market_status` text,
	`latest_version` text,
	`update_available` integer,
	`removed` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`agent_id`) REFERENCES `agent`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`current_snapshot_id`) REFERENCES `agent_official_snapshot`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `agent_official_profile_official_id_uq` ON `agent_official_profile` (`official_id`);--> statement-breakpoint
CREATE INDEX `agent_official_profile_enabled_idx` ON `agent_official_profile` (`is_enabled`);--> statement-breakpoint
CREATE INDEX `agent_official_profile_update_idx` ON `agent_official_profile` (`update_available`);--> statement-breakpoint
CREATE TABLE `agent_official_skill_binding` (
	`id` text PRIMARY KEY NOT NULL,
	`agent_id` text NOT NULL,
	`snapshot_id` text NOT NULL,
	`official_skill_id` integer NOT NULL,
	`skill_id` text NOT NULL,
	`version` text NOT NULL,
	`content_hash` text NOT NULL,
	`is_enabled` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`agent_id`) REFERENCES `agent`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`snapshot_id`) REFERENCES `agent_official_snapshot`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`skill_id`) REFERENCES `agent_global_skill`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `agent_official_skill_binding_identity_uq` ON `agent_official_skill_binding` (`agent_id`,`snapshot_id`,`official_skill_id`);--> statement-breakpoint
CREATE INDEX `agent_official_skill_binding_agent_idx` ON `agent_official_skill_binding` (`agent_id`);--> statement-breakpoint
CREATE INDEX `agent_official_skill_binding_snapshot_idx` ON `agent_official_skill_binding` (`snapshot_id`);--> statement-breakpoint
CREATE TABLE `agent_official_snapshot` (
	`id` text PRIMARY KEY NOT NULL,
	`official_id` integer NOT NULL,
	`version` text NOT NULL,
	`content_hash` text NOT NULL,
	`payload` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `agent_official_snapshot_identity_uq` ON `agent_official_snapshot` (`official_id`,`version`,`content_hash`);--> statement-breakpoint
CREATE INDEX `agent_official_snapshot_official_idx` ON `agent_official_snapshot` (`official_id`);--> statement-breakpoint
ALTER TABLE `agent_session` ADD `official_snapshot_id` text REFERENCES agent_official_snapshot(id);