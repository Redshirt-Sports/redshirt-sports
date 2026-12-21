CREATE TABLE "published_wire_players" (
	"recruitment_id" bigint PRIMARY KEY NOT NULL,
	"player_id" bigint NOT NULL,
	"sport_id" text NOT NULL,
	"kind" text NOT NULL,
	"cycle_year" smallint NOT NULL,
	"status" text NOT NULL,
	"status_tab" text GENERATED ALWAYS AS (case when status in ('signed', 'enrolled') then 'committed' else status end) STORED NOT NULL,
	"last_at" timestamp with time zone NOT NULL,
	"last_event_id" bigint NOT NULL,
	"first_name" text NOT NULL,
	"last_name" text NOT NULL,
	"position" text,
	"class_at_entry" text,
	"is_grad_transfer" boolean NOT NULL,
	"origin_school_id" text,
	"origin_school_name" text,
	"origin_division_id" text,
	"origin_subdivision_id" text,
	"destination_school_id" text,
	"destination_school_name" text,
	"destination_division_id" text,
	"destination_subdivision_id" text,
	"search_text" text NOT NULL,
	"rows" jsonb NOT NULL,
	"push_id" bigint,
	CONSTRAINT "published_wire_players_kind_check" CHECK ("published_wire_players"."kind" in ('transfer', 'high_school'))
);
--> statement-breakpoint
ALTER TABLE "published_wire_players" ADD CONSTRAINT "published_wire_players_recruitment_id_recruitments_id_fk" FOREIGN KEY ("recruitment_id") REFERENCES "public"."recruitments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "published_wire_players" ADD CONSTRAINT "published_wire_players_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "published_wire_players" ADD CONSTRAINT "published_wire_players_sport_id_sports_id_fk" FOREIGN KEY ("sport_id") REFERENCES "public"."sports"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "published_wire_players" ADD CONSTRAINT "published_wire_players_push_id_portal_pushes_id_fk" FOREIGN KEY ("push_id") REFERENCES "public"."portal_pushes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "published_wire_players_newest_index" ON "published_wire_players" USING btree ("sport_id","kind","cycle_year","last_at" DESC NULLS FIRST,"last_event_id" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "published_wire_players_name_index" ON "published_wire_players" USING btree ("sport_id","kind","cycle_year","last_name","first_name");--> statement-breakpoint
CREATE INDEX "published_wire_players_status_index" ON "published_wire_players" USING btree ("sport_id","kind","cycle_year","status_tab","last_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "published_wire_players_origin_school_index" ON "published_wire_players" USING btree ("origin_school_id");--> statement-breakpoint
CREATE INDEX "published_wire_players_destination_school_index" ON "published_wire_players" USING btree ("destination_school_id");--> statement-breakpoint
CREATE INDEX "published_wire_players_search_trgm_index" ON "published_wire_players" USING gin ("search_text" extensions.gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "published_wire_players_player_id_index" ON "published_wire_players" USING btree ("player_id");--> statement-breakpoint
CREATE INDEX "published_wire_players_push_id_index" ON "published_wire_players" USING btree ("push_id");--> statement-breakpoint
-- Public reads go through the server's own connection, like the other
-- published tables: RLS on, no policies, so the Data API roles get nothing.
ALTER TABLE "published_wire_players" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- Backfill from what's already published, so the tracker isn't empty until
-- the next push. The push builds rows the same way (`portal-publish.ts`).
INSERT INTO "published_wire_players" (
  "recruitment_id", "player_id", "sport_id", "kind", "cycle_year", "status",
  "last_at", "last_event_id", "first_name", "last_name", "position",
  "class_at_entry", "is_grad_transfer",
  "origin_school_id", "origin_school_name", "origin_division_id", "origin_subdivision_id",
  "destination_school_id", "destination_school_name", "destination_division_id",
  "destination_subdivision_id", "search_text", "rows", "push_id"
)
SELECT l.recruitment_id, l.player_id, l.sport_id, l.kind, l.cycle_year,
       l.row ->> 'status', l.occurred_at, l.event_id,
       l.row ->> 'firstName', l.row ->> 'lastName', l.row ->> 'position',
       l.row ->> 'classAtEntry', coalesce((l.row ->> 'isGradTransfer')::boolean, false),
       l.row -> 'origin' ->> 'schoolId', l.row -> 'origin' ->> 'schoolName',
       l.row -> 'origin' ->> 'divisionId', l.row -> 'origin' ->> 'subdivisionId',
       l.row -> 'destination' ->> 'schoolId', l.row -> 'destination' ->> 'schoolName',
       l.row -> 'destination' ->> 'divisionId', l.row -> 'destination' ->> 'subdivisionId',
       lower(concat_ws(' ',
         l.row ->> 'firstName', l.row ->> 'lastName', l.row ->> 'suffix',
         os.short_name, os.name, l.row -> 'origin' ->> 'schoolName',
         ds.short_name, ds.name, l.row -> 'destination' ->> 'schoolName')),
       (SELECT jsonb_agg(m.row ORDER BY m.occurred_at DESC, m.event_id DESC)
          FROM "published_wire_events" m
         WHERE m.recruitment_id = l.recruitment_id),
       l.push_id
FROM (
  SELECT DISTINCT ON (w.recruitment_id)
         w.recruitment_id, w.player_id, w.sport_id, w.kind, w.cycle_year,
         w.occurred_at, w.event_id, w.row, w.push_id
  FROM "published_wire_events" w
  ORDER BY w.recruitment_id, w.occurred_at DESC, w.event_id DESC
) l
LEFT JOIN "schools" os ON os.id = l.row -> 'origin' ->> 'schoolId'
LEFT JOIN "schools" ds ON ds.id = l.row -> 'destination' ->> 'schoolId';
