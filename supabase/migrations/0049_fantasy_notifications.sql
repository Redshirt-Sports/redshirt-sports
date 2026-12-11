CREATE TABLE "fantasy_notifications" (
	"id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
	"updated_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
	"user_id" text NOT NULL,
	"league_id" text NOT NULL,
	"kind" text NOT NULL,
	"message" text NOT NULL,
	"href" text NOT NULL,
	"read_at" timestamp with time zone,
	CONSTRAINT "fantasy_notifications_kind_check" CHECK ("fantasy_notifications"."kind" in ('trade_offer', 'trade_answer', 'waiver', 'week_result', 'draft'))
);
--> statement-breakpoint
ALTER TABLE "fantasy_notifications" ADD CONSTRAINT "fantasy_notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fantasy_notifications" ADD CONSTRAINT "fantasy_notifications_league_id_fantasy_leagues_id_fk" FOREIGN KEY ("league_id") REFERENCES "public"."fantasy_leagues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fantasy_notifications_user_id_created_at_index" ON "fantasy_notifications" USING btree ("user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "fantasy_notifications_unread_index" ON "fantasy_notifications" USING btree ("user_id") WHERE "fantasy_notifications"."read_at" is null;--> statement-breakpoint
CREATE INDEX "fantasy_notifications_league_id_index" ON "fantasy_notifications" USING btree ("league_id");--> statement-breakpoint
ALTER TABLE "fantasy_notifications" ENABLE ROW LEVEL SECURITY;