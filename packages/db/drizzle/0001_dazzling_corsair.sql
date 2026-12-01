CREATE TABLE "client_errors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text,
	"route" text NOT NULL,
	"message" text NOT NULL,
	"stack" text,
	"client_version" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "embedding_usage" (
	"user_id" text NOT NULL,
	"day" date NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "embedding_usage_user_id_day_pk" PRIMARY KEY("user_id","day")
);
--> statement-breakpoint
CREATE TABLE "rate_limits" (
	"key" text NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "rate_limits_key_window_start_pk" PRIMARY KEY("key","window_start")
);
--> statement-breakpoint
DROP INDEX "items_embedding_hnsw_idx";--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "private" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "embedding_model" text;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "embedding_content_hash" text;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "embedding_attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "embedding_usage" ADD CONSTRAINT "embedding_usage_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "client_errors_created_at_idx" ON "client_errors" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "items_user_id_uidx" ON "items" USING btree ("user_id","id");--> statement-breakpoint
CREATE INDEX "items_user_changes_idx" ON "items" USING btree ("user_id","updated_at","id");--> statement-breakpoint
CREATE INDEX "items_embedding_hnsw_idx" ON "items" USING hnsw ("embedding" halfvec_cosine_ops) WHERE "items"."embedding" IS NOT NULL AND "items"."deleted_at" IS NULL AND "items"."embedding_status" = 'ready';