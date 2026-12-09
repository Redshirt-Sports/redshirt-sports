CREATE TABLE "fantasy_draft_picks" (
	"id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
	"updated_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
	"draft_id" text NOT NULL,
	"overall" smallint NOT NULL,
	"round" smallint NOT NULL,
	"team_id" text NOT NULL,
	"athlete_id" text NOT NULL,
	"is_auto" boolean DEFAULT false NOT NULL,
	CONSTRAINT "fantasy_draft_picks_draft_id_overall_unique" UNIQUE("draft_id","overall"),
	CONSTRAINT "fantasy_draft_picks_draft_id_athlete_id_unique" UNIQUE("draft_id","athlete_id")
);
--> statement-breakpoint
CREATE TABLE "fantasy_draft_queue" (
	"team_id" text NOT NULL,
	"athlete_id" text NOT NULL,
	"rank" smallint NOT NULL,
	"created_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
	"updated_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT "fantasy_draft_queue_team_id_athlete_id_pk" PRIMARY KEY("team_id","athlete_id")
);
--> statement-breakpoint
CREATE TABLE "fantasy_drafts" (
	"id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
	"updated_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
	"league_id" text NOT NULL,
	"status" text DEFAULT 'scheduled' NOT NULL,
	"starts_at" timestamp with time zone,
	"current_pick" smallint DEFAULT 1 NOT NULL,
	"pick_deadline" timestamp with time zone,
	"completed_at" timestamp with time zone,
	CONSTRAINT "fantasy_drafts_league_id_unique" UNIQUE("league_id"),
	CONSTRAINT "fantasy_drafts_status_check" CHECK ("fantasy_drafts"."status" in ('scheduled', 'live', 'complete'))
);
--> statement-breakpoint
CREATE TABLE "fantasy_trade_items" (
	"offer_id" text NOT NULL,
	"athlete_id" text NOT NULL,
	"from_team_id" text NOT NULL,
	CONSTRAINT "fantasy_trade_items_offer_id_athlete_id_pk" PRIMARY KEY("offer_id","athlete_id")
);
--> statement-breakpoint
CREATE TABLE "fantasy_trade_offers" (
	"id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
	"updated_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
	"league_id" text NOT NULL,
	"proposer_team_id" text NOT NULL,
	"recipient_team_id" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"message" text,
	"responded_at" timestamp with time zone,
	CONSTRAINT "fantasy_trade_offers_status_check" CHECK ("fantasy_trade_offers"."status" in ('pending', 'accepted', 'rejected', 'cancelled', 'failed'))
);
--> statement-breakpoint
CREATE TABLE "fantasy_transactions" (
	"id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
	"updated_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
	"league_id" text NOT NULL,
	"team_id" text NOT NULL,
	"kind" text NOT NULL,
	"added_athlete_id" text,
	"dropped_athlete_id" text,
	"trade_offer_id" text,
	CONSTRAINT "fantasy_transactions_kind_check" CHECK ("fantasy_transactions"."kind" in ('add', 'drop', 'waiver', 'trade'))
);
--> statement-breakpoint
CREATE TABLE "fantasy_waiver_claims" (
	"id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
	"updated_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
	"league_id" text NOT NULL,
	"team_id" text NOT NULL,
	"add_athlete_id" text NOT NULL,
	"drop_athlete_id" text,
	"rank" smallint NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"reason" text,
	"processed_at" timestamp with time zone,
	CONSTRAINT "fantasy_waiver_claims_status_check" CHECK ("fantasy_waiver_claims"."status" in ('pending', 'won', 'lost', 'cancelled'))
);
--> statement-breakpoint
CREATE TABLE "fantasy_waiver_holds" (
	"league_id" text NOT NULL,
	"athlete_id" text NOT NULL,
	"clears_at" timestamp with time zone NOT NULL,
	CONSTRAINT "fantasy_waiver_holds_league_id_athlete_id_pk" PRIMARY KEY("league_id","athlete_id")
);
--> statement-breakpoint
ALTER TABLE "fantasy_matchups" ADD COLUMN "home_seed" smallint;--> statement-breakpoint
ALTER TABLE "fantasy_matchups" ADD COLUMN "away_seed" smallint;--> statement-breakpoint
ALTER TABLE "fantasy_teams" ADD COLUMN "autodraft" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "fantasy_draft_picks" ADD CONSTRAINT "fantasy_draft_picks_draft_id_fantasy_drafts_id_fk" FOREIGN KEY ("draft_id") REFERENCES "public"."fantasy_drafts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fantasy_draft_picks" ADD CONSTRAINT "fantasy_draft_picks_team_id_fantasy_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."fantasy_teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fantasy_draft_picks" ADD CONSTRAINT "fantasy_draft_picks_athlete_id_athletes_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."athletes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fantasy_draft_queue" ADD CONSTRAINT "fantasy_draft_queue_team_id_fantasy_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."fantasy_teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fantasy_draft_queue" ADD CONSTRAINT "fantasy_draft_queue_athlete_id_athletes_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."athletes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fantasy_drafts" ADD CONSTRAINT "fantasy_drafts_league_id_fantasy_leagues_id_fk" FOREIGN KEY ("league_id") REFERENCES "public"."fantasy_leagues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fantasy_trade_items" ADD CONSTRAINT "fantasy_trade_items_offer_id_fantasy_trade_offers_id_fk" FOREIGN KEY ("offer_id") REFERENCES "public"."fantasy_trade_offers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fantasy_trade_items" ADD CONSTRAINT "fantasy_trade_items_athlete_id_athletes_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."athletes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fantasy_trade_items" ADD CONSTRAINT "fantasy_trade_items_from_team_id_fantasy_teams_id_fk" FOREIGN KEY ("from_team_id") REFERENCES "public"."fantasy_teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fantasy_trade_offers" ADD CONSTRAINT "fantasy_trade_offers_league_id_fantasy_leagues_id_fk" FOREIGN KEY ("league_id") REFERENCES "public"."fantasy_leagues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fantasy_trade_offers" ADD CONSTRAINT "fantasy_trade_offers_proposer_team_id_fantasy_teams_id_fk" FOREIGN KEY ("proposer_team_id") REFERENCES "public"."fantasy_teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fantasy_trade_offers" ADD CONSTRAINT "fantasy_trade_offers_recipient_team_id_fantasy_teams_id_fk" FOREIGN KEY ("recipient_team_id") REFERENCES "public"."fantasy_teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fantasy_transactions" ADD CONSTRAINT "fantasy_transactions_league_id_fantasy_leagues_id_fk" FOREIGN KEY ("league_id") REFERENCES "public"."fantasy_leagues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fantasy_transactions" ADD CONSTRAINT "fantasy_transactions_team_id_fantasy_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."fantasy_teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fantasy_transactions" ADD CONSTRAINT "fantasy_transactions_added_athlete_id_athletes_id_fk" FOREIGN KEY ("added_athlete_id") REFERENCES "public"."athletes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fantasy_transactions" ADD CONSTRAINT "fantasy_transactions_dropped_athlete_id_athletes_id_fk" FOREIGN KEY ("dropped_athlete_id") REFERENCES "public"."athletes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fantasy_transactions" ADD CONSTRAINT "fantasy_transactions_trade_offer_id_fantasy_trade_offers_id_fk" FOREIGN KEY ("trade_offer_id") REFERENCES "public"."fantasy_trade_offers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fantasy_waiver_claims" ADD CONSTRAINT "fantasy_waiver_claims_league_id_fantasy_leagues_id_fk" FOREIGN KEY ("league_id") REFERENCES "public"."fantasy_leagues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fantasy_waiver_claims" ADD CONSTRAINT "fantasy_waiver_claims_team_id_fantasy_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."fantasy_teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fantasy_waiver_claims" ADD CONSTRAINT "fantasy_waiver_claims_add_athlete_id_athletes_id_fk" FOREIGN KEY ("add_athlete_id") REFERENCES "public"."athletes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fantasy_waiver_claims" ADD CONSTRAINT "fantasy_waiver_claims_drop_athlete_id_athletes_id_fk" FOREIGN KEY ("drop_athlete_id") REFERENCES "public"."athletes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fantasy_waiver_holds" ADD CONSTRAINT "fantasy_waiver_holds_league_id_fantasy_leagues_id_fk" FOREIGN KEY ("league_id") REFERENCES "public"."fantasy_leagues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fantasy_waiver_holds" ADD CONSTRAINT "fantasy_waiver_holds_athlete_id_athletes_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."athletes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fantasy_draft_picks_team_id_index" ON "fantasy_draft_picks" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX "fantasy_draft_picks_athlete_id_index" ON "fantasy_draft_picks" USING btree ("athlete_id");--> statement-breakpoint
CREATE INDEX "fantasy_draft_queue_athlete_id_index" ON "fantasy_draft_queue" USING btree ("athlete_id");--> statement-breakpoint
CREATE INDEX "fantasy_drafts_open_index" ON "fantasy_drafts" USING btree ("status") WHERE "fantasy_drafts"."status" <> 'complete';--> statement-breakpoint
CREATE INDEX "fantasy_trade_items_athlete_id_index" ON "fantasy_trade_items" USING btree ("athlete_id");--> statement-breakpoint
CREATE INDEX "fantasy_trade_items_from_team_id_index" ON "fantasy_trade_items" USING btree ("from_team_id");--> statement-breakpoint
CREATE INDEX "fantasy_trade_offers_league_id_index" ON "fantasy_trade_offers" USING btree ("league_id");--> statement-breakpoint
CREATE INDEX "fantasy_trade_offers_proposer_team_id_index" ON "fantasy_trade_offers" USING btree ("proposer_team_id");--> statement-breakpoint
CREATE INDEX "fantasy_trade_offers_recipient_team_id_index" ON "fantasy_trade_offers" USING btree ("recipient_team_id");--> statement-breakpoint
CREATE INDEX "fantasy_transactions_league_id_created_at_index" ON "fantasy_transactions" USING btree ("league_id","created_at");--> statement-breakpoint
CREATE INDEX "fantasy_transactions_team_id_index" ON "fantasy_transactions" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX "fantasy_transactions_added_athlete_id_index" ON "fantasy_transactions" USING btree ("added_athlete_id");--> statement-breakpoint
CREATE INDEX "fantasy_transactions_dropped_athlete_id_index" ON "fantasy_transactions" USING btree ("dropped_athlete_id");--> statement-breakpoint
CREATE INDEX "fantasy_transactions_trade_offer_id_index" ON "fantasy_transactions" USING btree ("trade_offer_id");--> statement-breakpoint
CREATE INDEX "fantasy_waiver_claims_pending_index" ON "fantasy_waiver_claims" USING btree ("league_id") WHERE "fantasy_waiver_claims"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "fantasy_waiver_claims_team_id_index" ON "fantasy_waiver_claims" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX "fantasy_waiver_claims_add_athlete_id_index" ON "fantasy_waiver_claims" USING btree ("add_athlete_id");--> statement-breakpoint
CREATE INDEX "fantasy_waiver_claims_drop_athlete_id_index" ON "fantasy_waiver_claims" USING btree ("drop_athlete_id");--> statement-breakpoint
CREATE INDEX "fantasy_waiver_holds_athlete_id_index" ON "fantasy_waiver_holds" USING btree ("athlete_id");--> statement-breakpoint
ALTER TABLE "fantasy_drafts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "fantasy_draft_picks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "fantasy_draft_queue" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "fantasy_transactions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "fantasy_waiver_holds" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "fantasy_waiver_claims" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "fantasy_trade_offers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "fantasy_trade_items" ENABLE ROW LEVEL SECURITY;