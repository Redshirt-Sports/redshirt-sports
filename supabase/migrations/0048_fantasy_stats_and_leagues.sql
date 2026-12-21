CREATE TABLE "athlete_game_stats" (
	"id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
	"updated_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
	"athlete_id" text NOT NULL,
	"game_id" text NOT NULL,
	"week_id" text,
	"fantasy_week_id" text,
	"stats" jsonb NOT NULL,
	CONSTRAINT "athlete_game_stats_athlete_id_game_id_unique" UNIQUE("athlete_id","game_id")
);
--> statement-breakpoint
CREATE TABLE "athlete_week_points" (
	"id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
	"updated_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
	"athlete_id" text NOT NULL,
	"fantasy_week_id" text NOT NULL,
	"preset" text NOT NULL,
	"points" double precision NOT NULL,
	"games" smallint NOT NULL,
	CONSTRAINT "athlete_week_points_athlete_id_fantasy_week_id_preset_unique" UNIQUE("athlete_id","fantasy_week_id","preset")
);
--> statement-breakpoint
CREATE TABLE "athletes" (
	"id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
	"updated_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
	"sport_id" text NOT NULL,
	"kind" text DEFAULT 'player' NOT NULL,
	"provider" text NOT NULL,
	"external_id" text NOT NULL,
	"name" text NOT NULL,
	"first_name" text,
	"last_name" text,
	"position" text,
	"fantasy_position" text,
	"jersey" text,
	"class_year" text,
	"team_external_id" text,
	"school_id" text,
	"status" text DEFAULT 'active' NOT NULL,
	"player_id" bigint,
	"roster_seen_at" timestamp with time zone,
	CONSTRAINT "athletes_provider_external_id_unique" UNIQUE("provider","external_id"),
	CONSTRAINT "athletes_provider_check" CHECK ("athletes"."provider" in ('espn')),
	CONSTRAINT "athletes_kind_check" CHECK ("athletes"."kind" in ('player', 'team_defense')),
	CONSTRAINT "athletes_status_check" CHECK ("athletes"."status" in ('active', 'out', 'suspended', 'inactive')),
	CONSTRAINT "athletes_fantasy_position_check" CHECK ("athletes"."fantasy_position" in ('QB', 'RB', 'WR', 'TE', 'K', 'DST'))
);
--> statement-breakpoint
CREATE TABLE "fantasy_leagues" (
	"id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
	"updated_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
	"season_id" text NOT NULL,
	"name" text NOT NULL,
	"commissioner_user_id" text NOT NULL,
	"invite_code" text NOT NULL,
	"settings" jsonb NOT NULL,
	"status" text DEFAULT 'setup' NOT NULL,
	"first_week" smallint,
	"last_regular_week" smallint,
	CONSTRAINT "fantasy_leagues_invite_code_unique" UNIQUE("invite_code"),
	CONSTRAINT "fantasy_leagues_status_check" CHECK ("fantasy_leagues"."status" in ('setup', 'drafting', 'in_season', 'complete'))
);
--> statement-breakpoint
CREATE TABLE "fantasy_lineup_slots" (
	"id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
	"updated_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
	"team_id" text NOT NULL,
	"fantasy_week_id" text NOT NULL,
	"athlete_id" text NOT NULL,
	"slot" text NOT NULL,
	CONSTRAINT "fantasy_lineup_slots_team_id_fantasy_week_id_athlete_id_unique" UNIQUE("team_id","fantasy_week_id","athlete_id")
);
--> statement-breakpoint
CREATE TABLE "fantasy_matchups" (
	"id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
	"updated_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
	"league_id" text NOT NULL,
	"fantasy_week_id" text NOT NULL,
	"home_team_id" text NOT NULL,
	"away_team_id" text,
	"home_points" double precision,
	"away_points" double precision,
	"is_playoff" boolean DEFAULT false NOT NULL,
	"is_final" boolean DEFAULT false NOT NULL,
	CONSTRAINT "fantasy_matchups_league_id_fantasy_week_id_home_team_id_unique" UNIQUE("league_id","fantasy_week_id","home_team_id")
);
--> statement-breakpoint
CREATE TABLE "fantasy_roster_entries" (
	"id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
	"updated_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
	"league_id" text NOT NULL,
	"team_id" text NOT NULL,
	"athlete_id" text NOT NULL,
	"slot" text DEFAULT 'BENCH' NOT NULL,
	CONSTRAINT "fantasy_roster_entries_league_id_athlete_id_unique" UNIQUE("league_id","athlete_id")
);
--> statement-breakpoint
CREATE TABLE "fantasy_teams" (
	"id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
	"updated_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
	"league_id" text NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"draft_position" smallint,
	"waiver_priority" smallint,
	CONSTRAINT "fantasy_teams_league_id_user_id_unique" UNIQUE("league_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "fantasy_weeks" (
	"id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
	"updated_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
	"season_id" text NOT NULL,
	"number" smallint NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"games" smallint NOT NULL,
	"first_kickoff_at" timestamp with time zone,
	CONSTRAINT "fantasy_weeks_season_id_number_unique" UNIQUE("season_id","number")
);
--> statement-breakpoint
ALTER TABLE "athlete_game_stats" ADD CONSTRAINT "athlete_game_stats_athlete_id_athletes_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."athletes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "athlete_game_stats" ADD CONSTRAINT "athlete_game_stats_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "athlete_game_stats" ADD CONSTRAINT "athlete_game_stats_week_id_weeks_id_fk" FOREIGN KEY ("week_id") REFERENCES "public"."weeks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "athlete_game_stats" ADD CONSTRAINT "athlete_game_stats_fantasy_week_id_fantasy_weeks_id_fk" FOREIGN KEY ("fantasy_week_id") REFERENCES "public"."fantasy_weeks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "athlete_week_points" ADD CONSTRAINT "athlete_week_points_athlete_id_athletes_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."athletes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "athlete_week_points" ADD CONSTRAINT "athlete_week_points_fantasy_week_id_fantasy_weeks_id_fk" FOREIGN KEY ("fantasy_week_id") REFERENCES "public"."fantasy_weeks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "athletes" ADD CONSTRAINT "athletes_sport_id_sports_id_fk" FOREIGN KEY ("sport_id") REFERENCES "public"."sports"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "athletes" ADD CONSTRAINT "athletes_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "athletes" ADD CONSTRAINT "athletes_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fantasy_leagues" ADD CONSTRAINT "fantasy_leagues_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fantasy_leagues" ADD CONSTRAINT "fantasy_leagues_commissioner_user_id_users_table_id_fk" FOREIGN KEY ("commissioner_user_id") REFERENCES "public"."users_table"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fantasy_lineup_slots" ADD CONSTRAINT "fantasy_lineup_slots_team_id_fantasy_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."fantasy_teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fantasy_lineup_slots" ADD CONSTRAINT "fantasy_lineup_slots_fantasy_week_id_fantasy_weeks_id_fk" FOREIGN KEY ("fantasy_week_id") REFERENCES "public"."fantasy_weeks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fantasy_lineup_slots" ADD CONSTRAINT "fantasy_lineup_slots_athlete_id_athletes_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."athletes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fantasy_matchups" ADD CONSTRAINT "fantasy_matchups_league_id_fantasy_leagues_id_fk" FOREIGN KEY ("league_id") REFERENCES "public"."fantasy_leagues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fantasy_matchups" ADD CONSTRAINT "fantasy_matchups_fantasy_week_id_fantasy_weeks_id_fk" FOREIGN KEY ("fantasy_week_id") REFERENCES "public"."fantasy_weeks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fantasy_matchups" ADD CONSTRAINT "fantasy_matchups_home_team_id_fantasy_teams_id_fk" FOREIGN KEY ("home_team_id") REFERENCES "public"."fantasy_teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fantasy_matchups" ADD CONSTRAINT "fantasy_matchups_away_team_id_fantasy_teams_id_fk" FOREIGN KEY ("away_team_id") REFERENCES "public"."fantasy_teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fantasy_roster_entries" ADD CONSTRAINT "fantasy_roster_entries_league_id_fantasy_leagues_id_fk" FOREIGN KEY ("league_id") REFERENCES "public"."fantasy_leagues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fantasy_roster_entries" ADD CONSTRAINT "fantasy_roster_entries_team_id_fantasy_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."fantasy_teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fantasy_roster_entries" ADD CONSTRAINT "fantasy_roster_entries_athlete_id_athletes_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."athletes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fantasy_teams" ADD CONSTRAINT "fantasy_teams_league_id_fantasy_leagues_id_fk" FOREIGN KEY ("league_id") REFERENCES "public"."fantasy_leagues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fantasy_teams" ADD CONSTRAINT "fantasy_teams_user_id_users_table_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users_table"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fantasy_weeks" ADD CONSTRAINT "fantasy_weeks_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "athlete_game_stats_game_id_index" ON "athlete_game_stats" USING btree ("game_id");--> statement-breakpoint
CREATE INDEX "athlete_game_stats_week_id_index" ON "athlete_game_stats" USING btree ("week_id");--> statement-breakpoint
CREATE INDEX "athlete_game_stats_fantasy_week_id_index" ON "athlete_game_stats" USING btree ("fantasy_week_id");--> statement-breakpoint
CREATE INDEX "athlete_week_points_fantasy_week_id_preset_index" ON "athlete_week_points" USING btree ("fantasy_week_id","preset");--> statement-breakpoint
CREATE INDEX "athletes_sport_id_index" ON "athletes" USING btree ("sport_id");--> statement-breakpoint
CREATE INDEX "athletes_team_external_id_index" ON "athletes" USING btree ("team_external_id");--> statement-breakpoint
CREATE INDEX "athletes_school_id_index" ON "athletes" USING btree ("school_id");--> statement-breakpoint
CREATE INDEX "athletes_player_id_index" ON "athletes" USING btree ("player_id");--> statement-breakpoint
CREATE INDEX "fantasy_leagues_season_id_index" ON "fantasy_leagues" USING btree ("season_id");--> statement-breakpoint
CREATE INDEX "fantasy_leagues_commissioner_user_id_index" ON "fantasy_leagues" USING btree ("commissioner_user_id");--> statement-breakpoint
CREATE INDEX "fantasy_lineup_slots_fantasy_week_id_index" ON "fantasy_lineup_slots" USING btree ("fantasy_week_id");--> statement-breakpoint
CREATE INDEX "fantasy_lineup_slots_athlete_id_index" ON "fantasy_lineup_slots" USING btree ("athlete_id");--> statement-breakpoint
CREATE INDEX "fantasy_matchups_fantasy_week_id_index" ON "fantasy_matchups" USING btree ("fantasy_week_id");--> statement-breakpoint
CREATE INDEX "fantasy_matchups_home_team_id_index" ON "fantasy_matchups" USING btree ("home_team_id");--> statement-breakpoint
CREATE INDEX "fantasy_matchups_away_team_id_index" ON "fantasy_matchups" USING btree ("away_team_id");--> statement-breakpoint
CREATE INDEX "fantasy_roster_entries_team_id_index" ON "fantasy_roster_entries" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX "fantasy_roster_entries_athlete_id_index" ON "fantasy_roster_entries" USING btree ("athlete_id");--> statement-breakpoint
CREATE INDEX "fantasy_teams_user_id_index" ON "fantasy_teams" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "fantasy_weeks_starts_at_index" ON "fantasy_weeks" USING btree ("starts_at");--> statement-breakpoint
-- Same as every table since 0020: deny-by-default for the Supabase data API.
ALTER TABLE "fantasy_weeks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "athletes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "athlete_game_stats" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "athlete_week_points" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "fantasy_leagues" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "fantasy_teams" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "fantasy_roster_entries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "fantasy_lineup_slots" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "fantasy_matchups" ENABLE ROW LEVEL SECURITY;
