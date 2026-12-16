CREATE TABLE "reader_notes" (
	"id" text PRIMARY KEY NOT NULL,
	"book_id" text NOT NULL,
	"chapter_index" integer NOT NULL,
	"selected_text" text NOT NULL,
	"context_snippet" text DEFAULT '' NOT NULL,
	"note_type" varchar(24) DEFAULT 'glossary' NOT NULL,
	"comment" text NOT NULL,
	"status" varchar(16) DEFAULT 'open' NOT NULL,
	"resolution_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "books" ADD COLUMN "book_summary_my" text;--> statement-breakpoint
ALTER TABLE "books" ADD COLUMN "style_guide_my" text;--> statement-breakpoint
ALTER TABLE "books" ADD COLUMN "setup_completed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "glossary_terms" ADD COLUMN "kind" varchar(24) DEFAULT 'concept' NOT NULL;--> statement-breakpoint
ALTER TABLE "reader_notes" ADD CONSTRAINT "reader_notes_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_reader_notes_book_status" ON "reader_notes" USING btree ("book_id","status");--> statement-breakpoint
CREATE INDEX "idx_reader_notes_book_chapter" ON "reader_notes" USING btree ("book_id","chapter_index");