CREATE TABLE `first_grant_buffer_attempts` (
	`attempt_key` text PRIMARY KEY NOT NULL,
	`claim_token` text NOT NULL,
	`claimed_at` text NOT NULL,
	`hosted_slot` text,
	`outcome` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `first_grant_buffer_attempts_hosted_slot_unique` ON `first_grant_buffer_attempts` (`hosted_slot`);