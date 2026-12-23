CREATE SCHEMA IF NOT EXISTS "migration_backup";
--> statement-breakpoint
CREATE TABLE "migration_backup"."habit_logs_0012" (LIKE "habit_logs", "kept" boolean NOT NULL);
--> statement-breakpoint
INSERT INTO "migration_backup"."habit_logs_0012" ("id", "habit_id", "date", "completed_at", "completed", "note", "created_at", "kept")
SELECT "id", "habit_id", "date", "completed_at", "completed", "note", "created_at", "position" = 1
FROM (
	SELECT *,
		row_number() OVER (PARTITION BY "habit_id", "date" ORDER BY "created_at", "id") AS "position",
		count(*) OVER (PARTITION BY "habit_id", "date") AS "copies"
	FROM "habit_logs"
	WHERE "date" IS NOT NULL
) AS "ranked"
WHERE "copies" > 1;
--> statement-breakpoint
UPDATE "habit_logs" SET "completed" = true
WHERE "completed" IS NOT TRUE AND "id" IN (
	SELECT "oldest"."id"
	FROM "migration_backup"."habit_logs_0012" AS "oldest"
	JOIN "migration_backup"."habit_logs_0012" AS "copy" USING ("habit_id", "date")
	WHERE "oldest"."kept" AND "copy"."completed"
);
--> statement-breakpoint
DELETE FROM "habit_logs" USING "migration_backup"."habit_logs_0012" AS "saved"
WHERE "saved"."id" = "habit_logs"."id" AND NOT "saved"."kept";
--> statement-breakpoint
CREATE TABLE "migration_backup"."pomodoro_sessions_0012" (LIKE "pomodoro_sessions");
--> statement-breakpoint
WITH "ranked" AS (
	SELECT "id", row_number() OVER (PARTITION BY "user_id", "start_time" ORDER BY "created_at", "id") AS "position"
	FROM "pomodoro_sessions"
), "removed" AS (
	DELETE FROM "pomodoro_sessions" USING "ranked"
	WHERE "ranked"."id" = "pomodoro_sessions"."id" AND "ranked"."position" > 1
	RETURNING "pomodoro_sessions".*
)
INSERT INTO "migration_backup"."pomodoro_sessions_0012" ("id", "user_id", "task_id", "duration", "type", "start_time", "end_time", "completed_at", "created_at")
SELECT "id", "user_id", "task_id", "duration", "type", "start_time", "end_time", "completed_at", "created_at" FROM "removed";
--> statement-breakpoint
CREATE UNIQUE INDEX "habit_logs_habit_date_idx" ON "habit_logs" USING btree ("habit_id","date");--> statement-breakpoint
CREATE UNIQUE INDEX "pomodoro_sessions_user_start_idx" ON "pomodoro_sessions" USING btree ("user_id","start_time");
