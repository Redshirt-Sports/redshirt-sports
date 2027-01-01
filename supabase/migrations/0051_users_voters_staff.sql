-- Split users_table into a thin "users" plus "voters" and "staff_roles", so a
-- fantasy player or bracket entrant is just a user, and one person can be both
-- a voter and staff. Renamed in place, never recreated: every row and every
-- foreign key that points at a user follows the rename.
ALTER TABLE "users_table" RENAME TO "users";--> statement-breakpoint
ALTER TABLE "users" RENAME CONSTRAINT "users_table_pkey" TO "users_pkey";--> statement-breakpoint
ALTER TABLE "users" RENAME COLUMN "firstName" TO "first_name";--> statement-breakpoint
ALTER TABLE "users" RENAME COLUMN "lastName" TO "last_name";--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "created_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
CREATE TABLE "voters" (
	"user_id" text PRIMARY KEY NOT NULL,
	"organization" text,
	"organization_role" text,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
	"updated_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE TABLE "staff_roles" (
	"user_id" text NOT NULL,
	"role" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_roles_user_id_role_pk" PRIMARY KEY("user_id","role"),
	CONSTRAINT "staff_roles_role_check" CHECK ("staff_roles"."role" in ('admin', 'portal', 'recruiting', 'ballots', 'postseason'))
);
--> statement-breakpoint
ALTER TABLE "voters" ADD CONSTRAINT "voters_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_roles" ADD CONSTRAINT "staff_roles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Voters: everyone credentialed now, plus anyone who ever held a poll seat or
-- cast a ballot, whose organization still shows beside those ballots. Other
-- accounts' organization stays in Clerk's public metadata.
INSERT INTO "voters" ("user_id", "organization", "organization_role", "active")
SELECT u."id", u."organization", u."organizationRole", u."isVoter"
FROM "users" u
WHERE u."isVoter"
	OR EXISTS (SELECT 1 FROM "poll_voters" pv WHERE pv."user_id" = u."id")
	OR EXISTS (SELECT 1 FROM "ballots" b WHERE b."user_id" = u."id")
	OR EXISTS (SELECT 1 FROM "poll_missed_ballots" m WHERE m."user_id" = u."id");--> statement-breakpoint
INSERT INTO "staff_roles" ("user_id", "role")
SELECT "id", 'admin' FROM "users" WHERE "isAdmin"
UNION
SELECT "id", unnest("roles") FROM "users";--> statement-breakpoint
ALTER TABLE "users" DROP CONSTRAINT "users_table_roles_check";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "organization";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "organizationRole";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "isAdmin";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "isVoter";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "roles";--> statement-breakpoint
-- Foreign keys keep their old names through a rename; match the schema's.
ALTER TABLE "ballots" RENAME CONSTRAINT "ballots_user_id_users_table_id_fk" TO "ballots_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "bowl_projections" RENAME CONSTRAINT "bowl_projections_created_by_user_id_users_table_id_fk" TO "bowl_projections_created_by_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "bowl_projections" RENAME CONSTRAINT "bowl_projections_published_by_user_id_users_table_id_fk" TO "bowl_projections_published_by_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "bracket_editions" RENAME CONSTRAINT "bracket_editions_published_by_user_id_users_table_id_fk" TO "bracket_editions_published_by_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "fantasy_leagues" RENAME CONSTRAINT "fantasy_leagues_commissioner_user_id_users_table_id_fk" TO "fantasy_leagues_commissioner_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "fantasy_teams" RENAME CONSTRAINT "fantasy_teams_user_id_users_table_id_fk" TO "fantasy_teams_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "player_audit_log" RENAME CONSTRAINT "player_audit_log_actor_user_id_users_table_id_fk" TO "player_audit_log_actor_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "player_duplicate_dismissals" RENAME CONSTRAINT "player_duplicate_dismissals_dismissed_by_user_id_users_table_id_fk" TO "player_duplicate_dismissals_dismissed_by_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "player_external_ids" RENAME CONSTRAINT "player_external_ids_created_by_user_id_users_table_id_fk" TO "player_external_ids_created_by_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "player_film" RENAME CONSTRAINT "player_film_created_by_user_id_users_table_id_fk" TO "player_film_created_by_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "player_submissions" RENAME CONSTRAINT "player_submissions_reviewed_by_user_id_users_table_id_fk" TO "player_submissions_reviewed_by_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "poll_missed_ballots" RENAME CONSTRAINT "poll_missed_ballots_user_id_users_table_id_fk" TO "poll_missed_ballots_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "poll_voters" RENAME CONSTRAINT "poll_voters_user_id_users_table_id_fk" TO "poll_voters_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "portal_pushes" RENAME CONSTRAINT "portal_pushes_actor_user_id_users_table_id_fk" TO "portal_pushes_actor_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "recruitment_events" RENAME CONSTRAINT "recruitment_events_created_by_user_id_users_table_id_fk" TO "recruitment_events_created_by_user_id_users_id_fk";--> statement-breakpoint
-- Deny by default, like every other table (users keeps its setting through the rename).
ALTER TABLE "voters" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "staff_roles" ENABLE ROW LEVEL SECURITY;
