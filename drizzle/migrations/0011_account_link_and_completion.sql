ALTER TABLE "pomodoro_active_state" DROP CONSTRAINT "pomodoro_active_state_task_id_tasks_id_fk";
--> statement-breakpoint
ALTER TABLE "pomodoro_sessions" DROP CONSTRAINT "pomodoro_sessions_task_id_tasks_id_fk";
--> statement-breakpoint
ALTER TABLE "tasks" DROP CONSTRAINT "tasks_parent_task_id_tasks_id_fk";
--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "completed_at" timestamp;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "oidc_subject" varchar(255);--> statement-breakpoint
ALTER TABLE "pomodoro_active_state" ADD CONSTRAINT "pomodoro_active_state_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pomodoro_sessions" ADD CONSTRAINT "pomodoro_sessions_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_parent_task_id_tasks_id_fk" FOREIGN KEY ("parent_task_id") REFERENCES "public"."tasks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_oidc_subject_unique" UNIQUE("oidc_subject");--> statement-breakpoint
UPDATE "tasks" SET "completed_at" = "tasks"."updated_at"
FROM "columns"
WHERE "columns"."id" = "tasks"."column_id" AND lower(btrim("columns"."name")) IN ('done', 'completed');
--> statement-breakpoint
CREATE FUNCTION "set_task_completed_at"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  in_done_column boolean;
BEGIN
  SELECT lower(btrim("name")) IN ('done', 'completed') INTO in_done_column
  FROM "columns" WHERE "id" = NEW."column_id";

  IF in_done_column IS NOT TRUE THEN
    NEW."completed_at" := NULL;
  ELSIF NEW."completed_at" IS NULL THEN
    NEW."completed_at" := timezone('utc', now());
  END IF;

  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "tasks_set_completed_at"
BEFORE INSERT OR UPDATE OF "column_id" ON "tasks"
FOR EACH ROW EXECUTE FUNCTION "set_task_completed_at"();
