CREATE TABLE "assets" (
	"id" text PRIMARY KEY NOT NULL,
	"book_id" text NOT NULL,
	"chapter_index" integer NOT NULL,
	"filename" text NOT NULL,
	"blob_key" text NOT NULL,
	"content_type" varchar(64) DEFAULT 'image/webp' NOT NULL,
	"size_bytes" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "books" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_email" text NOT NULL,
	"title" text NOT NULL,
	"title_my" text,
	"author" text DEFAULT '' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"format" varchar(16) DEFAULT 'epub' NOT NULL,
	"cover_blob_key" text,
	"cover_palette" varchar(32) DEFAULT 'jade' NOT NULL,
	"source_blob_key" text,
	"source_size_bytes" integer DEFAULT 0 NOT NULL,
	"register" varchar(16) DEFAULT 'modern' NOT NULL,
	"status" varchar(16) DEFAULT 'inbox' NOT NULL,
	"total_chapters" integer DEFAULT 0 NOT NULL,
	"total_words" integer DEFAULT 0 NOT NULL,
	"current_chapter" integer DEFAULT 1 NOT NULL,
	"last_read_chapter" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chapters" (
	"id" text PRIMARY KEY NOT NULL,
	"book_id" text NOT NULL,
	"chapter_index" integer NOT NULL,
	"title_en" text DEFAULT '' NOT NULL,
	"title_my" text,
	"locator" text,
	"start_page" integer,
	"end_page" integer,
	"word_count_en" integer DEFAULT 0 NOT NULL,
	"word_count_my" integer DEFAULT 0 NOT NULL,
	"reading_minutes" integer DEFAULT 0 NOT NULL,
	"status" varchar(16) DEFAULT 'unread' NOT NULL,
	"total_chunks" integer DEFAULT 0 NOT NULL,
	"source_md" text,
	"translated_md" text,
	"recap_my" text,
	"takeaways_json" jsonb,
	"last_read_scroll_pct" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chunks" (
	"id" text PRIMARY KEY NOT NULL,
	"chapter_id" text NOT NULL,
	"chunk_index" integer NOT NULL,
	"source_md" text NOT NULL,
	"translated_md" text,
	"fluency_score" integer,
	"qa_report_json" jsonb,
	"status" varchar(16) DEFAULT 'pending' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "glossary_terms" (
	"id" text PRIMARY KEY NOT NULL,
	"book_id" text NOT NULL,
	"en_term" text NOT NULL,
	"my_term" text NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"first_chapter" integer,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pending_uploads" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_email" text NOT NULL,
	"blob_key" text NOT NULL,
	"format" varchar(16) DEFAULT 'epub' NOT NULL,
	"expected_bytes" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "assets" ADD CONSTRAINT "assets_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chapters" ADD CONSTRAINT "chapters_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chunks" ADD CONSTRAINT "chunks_chapter_id_chapters_id_fk" FOREIGN KEY ("chapter_id") REFERENCES "public"."chapters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "glossary_terms" ADD CONSTRAINT "glossary_terms_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_assets_book_id" ON "assets" USING btree ("book_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_assets_book_filename" ON "assets" USING btree ("book_id","filename");--> statement-breakpoint
CREATE INDEX "idx_books_owner_email" ON "books" USING btree ("owner_email");--> statement-breakpoint
CREATE INDEX "idx_books_status" ON "books" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_chapters_book_id" ON "chapters" USING btree ("book_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_chapters_book_index" ON "chapters" USING btree ("book_id","chapter_index");--> statement-breakpoint
CREATE INDEX "idx_chunks_chapter_id" ON "chunks" USING btree ("chapter_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_chunks_chapter_index" ON "chunks" USING btree ("chapter_id","chunk_index");--> statement-breakpoint
CREATE INDEX "idx_glossary_book_id" ON "glossary_terms" USING btree ("book_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_glossary_book_en_lower" ON "glossary_terms" USING btree ("book_id",lower("en_term"));--> statement-breakpoint
CREATE INDEX "idx_pending_uploads_expires" ON "pending_uploads" USING btree ("expires_at");