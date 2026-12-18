CREATE TYPE "public"."occurrence_status" AS ENUM('ACTIVE', 'SKIPPED');--> statement-breakpoint
CREATE TYPE "public"."recurrence_frequency" AS ENUM('DAILY', 'WEEKLY', 'MONTHLY', 'CUSTOM_DAYS');--> statement-breakpoint
CREATE TABLE "recurrence_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text DEFAULT 'local-user' NOT NULL,
	"title" varchar(200) NOT NULL,
	"description" text,
	"priority" "task_priority" DEFAULT 'MEDIUM' NOT NULL,
	"project_id" uuid,
	"tag_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"frequency" "recurrence_frequency" NOT NULL,
	"interval" integer DEFAULT 1 NOT NULL,
	"days_of_week" smallint[],
	"day_of_month" integer,
	"time_of_day" varchar(5) NOT NULL,
	"timezone" text NOT NULL,
	"anchor_date" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone,
	"max_occurrences" integer,
	"generated_count" integer DEFAULT 1 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "recurrence_rule_id" uuid;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "occurrence_index" integer;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "occurrence_status" "occurrence_status";--> statement-breakpoint
ALTER TABLE "recurrence_rules" ADD CONSTRAINT "recurrence_rules_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "recurrence_rules_user_active_idx" ON "recurrence_rules" USING btree ("user_id","active");--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_recurrence_rule_id_recurrence_rules_id_fk" FOREIGN KEY ("recurrence_rule_id") REFERENCES "public"."recurrence_rules"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "tasks_recurrence_occurrence_uidx" ON "tasks" USING btree ("recurrence_rule_id","occurrence_index") WHERE "tasks"."recurrence_rule_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "tasks_user_recurrence_rule_idx" ON "tasks" USING btree ("user_id","recurrence_rule_id");