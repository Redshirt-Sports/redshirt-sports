ALTER TABLE "high_schools" ADD COLUMN "mascot" text;--> statement-breakpoint
ALTER TABLE "high_schools" ADD COLUMN "primary_color" text;--> statement-breakpoint
ALTER TABLE "high_schools" ADD COLUMN "secondary_color" text;--> statement-breakpoint
ALTER TABLE "high_schools" ADD COLUMN "address" text;--> statement-breakpoint
ALTER TABLE "high_schools" ADD COLUMN "zip_code" text;--> statement-breakpoint
ALTER TABLE "high_schools" ADD COLUMN "website" text;--> statement-breakpoint
ALTER TABLE "high_schools" ADD COLUMN "socials" jsonb;--> statement-breakpoint
ALTER TABLE "high_schools" ADD COLUMN "abbreviation" text;--> statement-breakpoint
ALTER TABLE "high_schools" ADD COLUMN "known_as" text;--> statement-breakpoint
ALTER TABLE "high_schools" ADD COLUMN "state_association" text;--> statement-breakpoint
CREATE INDEX "high_schools_city_trgm_index" ON "high_schools" USING gin ("city" extensions.gin_trgm_ops);--> statement-breakpoint
ALTER TABLE "high_schools" ADD CONSTRAINT "high_schools_colors_check" CHECK ("high_schools"."primary_color" ~ '^#[0-9A-F]{6}$' and "high_schools"."secondary_color" ~ '^#[0-9A-F]{6}$');