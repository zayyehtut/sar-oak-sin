CREATE TABLE "invited_members" (
	"id" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"label" text DEFAULT '' NOT NULL,
	"invited_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_invited_members_email_lower" ON "invited_members" USING btree (lower("email"));