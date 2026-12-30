CREATE TABLE users (id TEXT PRIMARY KEY, google_sub TEXT NOT NULL UNIQUE, email TEXT NOT NULL, created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE oauth_states (state_hash TEXT PRIMARY KEY, verifier TEXT NOT NULL, expires_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE cloud_states (user_id TEXT PRIMARY KEY REFERENCES users(id), payload TEXT NOT NULL, version INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE push_subscriptions (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), subscription TEXT NOT NULL, updated_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE reminders (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), title TEXT NOT NULL, due_at INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', lease_until INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX reminders_due ON reminders(status, due_at, lease_until);
--> statement-breakpoint
CREATE INDEX reminders_user ON reminders(user_id, due_at);
--> statement-breakpoint
CREATE TABLE push_deliveries (reminder_id TEXT NOT NULL REFERENCES reminders(id), subscription_id TEXT NOT NULL, PRIMARY KEY(reminder_id, subscription_id));
--> statement-breakpoint
CREATE TABLE dispatch_control (id INTEGER PRIMARY KEY, next_at INTEGER NOT NULL);
