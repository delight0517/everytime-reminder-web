ALTER TABLE users ADD COLUMN kind TEXT NOT NULL DEFAULT 'google';
--> statement-breakpoint
ALTER TABLE users ADD COLUMN last_seen INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE INDEX users_guest_activity ON users(kind,last_seen);
