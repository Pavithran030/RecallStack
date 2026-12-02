ALTER TABLE "items" ADD COLUMN "pinned" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "collection" text;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "template" text;--> statement-breakpoint
CREATE INDEX "items_user_pinned_idx" ON "items" USING btree ("user_id","pinned","updated_at") WHERE "items"."deleted_at" IS NULL;