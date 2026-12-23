BEGIN;
DROP INDEX "habit_logs_habit_date_idx";
DROP INDEX "pomodoro_sessions_user_start_idx";
UPDATE "habit_logs" SET "completed" = "saved"."completed"
FROM "migration_backup"."habit_logs_0012" AS "saved"
WHERE "saved"."kept" AND "saved"."id" = "habit_logs"."id" AND "saved"."completed_at" = "habit_logs"."completed_at";
INSERT INTO "habit_logs" ("id", "habit_id", "date", "completed_at", "completed", "note", "created_at")
SELECT "id", "habit_id", "date", "completed_at", "completed", "note", "created_at"
FROM "migration_backup"."habit_logs_0012"
WHERE NOT "kept" AND "habit_id" IN (SELECT "id" FROM "habits");
INSERT INTO "pomodoro_sessions" ("id", "user_id", "task_id", "duration", "type", "start_time", "end_time", "completed_at", "created_at")
SELECT "saved"."id", "saved"."user_id", "tasks"."id", "saved"."duration", "saved"."type", "saved"."start_time", "saved"."end_time", "saved"."completed_at", "saved"."created_at"
FROM "migration_backup"."pomodoro_sessions_0012" AS "saved"
LEFT JOIN "tasks" ON "tasks"."id" = "saved"."task_id";
DROP TABLE "migration_backup"."habit_logs_0012";
DROP TABLE "migration_backup"."pomodoro_sessions_0012";
DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1798043263456;
COMMIT;
