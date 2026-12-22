CREATE TABLE IF NOT EXISTS "task_recurrence_exceptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"task_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"instance_date" date NOT NULL,
	"kind" varchar(20) NOT NULL,
	"moved_to" timestamp,
	"title_override" varchar(500),
	"description_override" text,
	"link_override" text,
	"note" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "task_recurrence_exceptions" ADD CONSTRAINT "task_recurrence_exceptions_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "task_recurrence_exceptions" ADD CONSTRAINT "task_recurrence_exceptions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "task_recurrence_exceptions_task_date_idx" ON "task_recurrence_exceptions" USING btree ("task_id","instance_date");
--> statement-breakpoint
DELETE FROM "task_completions" a
USING "task_completions" b
WHERE a."task_id" = b."task_id"
  AND a."completed_date" = b."completed_date"
  AND (
    a."completed_at" > b."completed_at"
    OR (a."completed_at" = b."completed_at" AND a."id" > b."id")
  );
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "task_completions_task_date_idx" ON "task_completions" USING btree ("task_id","completed_date");
