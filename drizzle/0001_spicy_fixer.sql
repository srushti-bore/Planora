DROP INDEX "tasks_user_completed_idx";--> statement-breakpoint
DROP INDEX "tasks_user_due_date_idx";--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "tasks_user_active_completed_idx" ON "tasks" USING btree ("user_id","deleted_at","completed");--> statement-breakpoint
CREATE INDEX "tasks_user_active_due_idx" ON "tasks" USING btree ("user_id","deleted_at","due_date");--> statement-breakpoint
CREATE INDEX "tasks_user_deleted_at_idx" ON "tasks" USING btree ("user_id","deleted_at");