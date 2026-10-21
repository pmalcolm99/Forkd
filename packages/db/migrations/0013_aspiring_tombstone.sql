ALTER TABLE "restaurant_photos" ADD COLUMN "source_ref" text;--> statement-breakpoint
ALTER TABLE "import_jobs" ADD COLUMN "draft" jsonb;