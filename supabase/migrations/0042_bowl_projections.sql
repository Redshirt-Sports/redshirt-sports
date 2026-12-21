CREATE TABLE "bowl_projection_picks" (
	"id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
	"updated_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
	"projection_id" text NOT NULL,
	"season_game_id" text NOT NULL,
	"side" text NOT NULL,
	"school_id" text NOT NULL,
	"replaces_school_id" text,
	CONSTRAINT "bowl_projection_picks_projection_game_side_unique" UNIQUE("projection_id","season_game_id","side"),
	CONSTRAINT "bowl_projection_picks_projection_school_unique" UNIQUE("projection_id","school_id"),
	CONSTRAINT "bowl_projection_picks_side_check" CHECK ("bowl_projection_picks"."side" in ('a', 'b')),
	CONSTRAINT "bowl_projection_picks_replaces_check" CHECK ("bowl_projection_picks"."replaces_school_id" is null or "bowl_projection_picks"."replaces_school_id" <> "bowl_projection_picks"."school_id")
);
--> statement-breakpoint
CREATE TABLE "bowl_projections" (
	"id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
	"updated_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
	"season_id" text NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"week_id" text,
	"author_sanity_id" text,
	"created_by_user_id" text,
	"article_url" text,
	"public_note" text,
	"published_at" timestamp with time zone,
	"published_by_user_id" text,
	CONSTRAINT "bowl_projections_identity_unique" UNIQUE NULLS NOT DISTINCT("season_id","kind","author_sanity_id","week_id"),
	CONSTRAINT "bowl_projections_kind_check" CHECK ("bowl_projections"."kind" in ('projection', 'official')),
	CONSTRAINT "bowl_projections_status_check" CHECK ("bowl_projections"."status" in ('draft', 'published')),
	CONSTRAINT "bowl_projections_identity_check" CHECK (("bowl_projections"."kind" = 'projection') = ("bowl_projections"."week_id" is not null and "bowl_projections"."author_sanity_id" is not null) and ("bowl_projections"."kind" = 'projection' or ("bowl_projections"."week_id" is null and "bowl_projections"."author_sanity_id" is null))),
	CONSTRAINT "bowl_projections_published_at_check" CHECK ("bowl_projections"."status" <> 'published' or "bowl_projections"."published_at" is not null),
	CONSTRAINT "bowl_projections_article_url_check" CHECK ("bowl_projections"."article_url" is null or "bowl_projections"."article_url" ~ '^https?://')
);
--> statement-breakpoint
CREATE TABLE "bowl_season_games" (
	"id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
	"updated_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
	"season_id" text NOT NULL,
	"bowl_sanity_id" text NOT NULL,
	"name" text NOT NULL,
	"short_name" text NOT NULL,
	"slug" text NOT NULL,
	"logo" jsonb,
	"site_label" text,
	"kickoff_at" timestamp with time zone,
	"kickoff_time_tba" boolean DEFAULT false NOT NULL,
	"tie_ins" text[] DEFAULT '{}'::text[] NOT NULL,
	CONSTRAINT "bowl_season_games_season_id_bowl_sanity_id_unique" UNIQUE("season_id","bowl_sanity_id"),
	CONSTRAINT "bowl_season_games_season_id_slug_unique" UNIQUE("season_id","slug")
);
--> statement-breakpoint
ALTER TABLE "users_table" DROP CONSTRAINT "users_table_roles_check";--> statement-breakpoint
ALTER TABLE "bowl_projection_picks" ADD CONSTRAINT "bowl_projection_picks_projection_id_bowl_projections_id_fk" FOREIGN KEY ("projection_id") REFERENCES "public"."bowl_projections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bowl_projection_picks" ADD CONSTRAINT "bowl_projection_picks_season_game_id_bowl_season_games_id_fk" FOREIGN KEY ("season_game_id") REFERENCES "public"."bowl_season_games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bowl_projection_picks" ADD CONSTRAINT "bowl_projection_picks_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bowl_projection_picks" ADD CONSTRAINT "bowl_projection_picks_replaces_school_id_schools_id_fk" FOREIGN KEY ("replaces_school_id") REFERENCES "public"."schools"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bowl_projections" ADD CONSTRAINT "bowl_projections_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bowl_projections" ADD CONSTRAINT "bowl_projections_week_id_weeks_id_fk" FOREIGN KEY ("week_id") REFERENCES "public"."weeks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bowl_projections" ADD CONSTRAINT "bowl_projections_created_by_user_id_users_table_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users_table"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bowl_projections" ADD CONSTRAINT "bowl_projections_published_by_user_id_users_table_id_fk" FOREIGN KEY ("published_by_user_id") REFERENCES "public"."users_table"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bowl_season_games" ADD CONSTRAINT "bowl_season_games_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bowl_projection_picks_season_game_id_index" ON "bowl_projection_picks" USING btree ("season_game_id");--> statement-breakpoint
CREATE INDEX "bowl_projection_picks_school_id_index" ON "bowl_projection_picks" USING btree ("school_id");--> statement-breakpoint
CREATE INDEX "bowl_projection_picks_replaces_school_id_index" ON "bowl_projection_picks" USING btree ("replaces_school_id");--> statement-breakpoint
CREATE INDEX "bowl_projections_week_id_index" ON "bowl_projections" USING btree ("week_id");--> statement-breakpoint
CREATE INDEX "bowl_projections_created_by_user_id_index" ON "bowl_projections" USING btree ("created_by_user_id");--> statement-breakpoint
CREATE INDEX "bowl_projections_published_by_user_id_index" ON "bowl_projections" USING btree ("published_by_user_id");--> statement-breakpoint
ALTER TABLE "users_table" ADD CONSTRAINT "users_table_roles_check" CHECK ("users_table"."roles" <@ array['portal', 'recruiting', 'ballots', 'postseason']::text[]);--> statement-breakpoint
-- Same as every table since 0020: deny-by-default for the Supabase data API.
ALTER TABLE "bowl_season_games" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "bowl_projections" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "bowl_projection_picks" ENABLE ROW LEVEL SECURITY;
