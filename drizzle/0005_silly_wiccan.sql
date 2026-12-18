CREATE TYPE "public"."model_role" AS ENUM('FAST', 'ADVANCED', 'FALLBACK');--> statement-breakpoint
CREATE TYPE "public"."usage_source" AS ENUM('PROVIDER_REPORTED', 'ESTIMATED_FALLBACK');--> statement-breakpoint
CREATE TYPE "public"."usage_status" AS ENUM('IN_PROGRESS', 'COMPLETED', 'ABORTED', 'FAILED');--> statement-breakpoint
CREATE TABLE "usage_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text DEFAULT 'local-user' NOT NULL,
	"request_id" varchar(64) NOT NULL,
	"model_id" varchar(100) NOT NULL,
	"model_role" "model_role" NOT NULL,
	"status" "usage_status" DEFAULT 'IN_PROGRESS' NOT NULL,
	"input_tokens" integer DEFAULT 0 NOT NULL,
	"output_tokens" integer DEFAULT 0 NOT NULL,
	"total_tokens" integer DEFAULT 0 NOT NULL,
	"usage_source" "usage_source" DEFAULT 'PROVIDER_REPORTED' NOT NULL,
	"estimated_cost_inr" numeric(12, 6) DEFAULT '0.000000' NOT NULL,
	"fallback_used" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "usage_records_tokens_non_negative" CHECK ("usage_records"."input_tokens" >= 0 AND "usage_records"."output_tokens" >= 0 AND "usage_records"."total_tokens" >= 0),
	CONSTRAINT "usage_records_cost_non_negative" CHECK ("usage_records"."estimated_cost_inr" >= 0)
);
--> statement-breakpoint
CREATE INDEX "usage_records_user_created_idx" ON "usage_records" USING btree ("user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "usage_records_user_status_created_idx" ON "usage_records" USING btree ("user_id","status","created_at");