-- Store each chore's turn length so later cycles stop inheriting deadlines
-- that disputes, swaps or admin edits had pushed out.
ALTER TABLE "chores" ADD COLUMN "deadline_window_minutes" INTEGER;

-- Backfill from each chore's first instance, preferring the deadline it was
-- created with (logged on its assigned/rotated event) over its current one.
UPDATE "chores" AS c
SET "deadline_window_minutes" = LEAST(43200, GREATEST(60,
      CEIL(EXTRACT(EPOCH FROM (first_instance.original_deadline - first_instance.created_at)) / 60)::INTEGER))
FROM (
  SELECT DISTINCT ON (t."chore_id")
    t."chore_id",
    t."created_at",
    COALESCE(
      (
        SELECT (e."payload" ->> 'deadline')::TIMESTAMPTZ
        FROM "task_activity_events" e
        WHERE e."task_id" = t."id"
          AND e."type" IN ('assigned', 'rotated')
          AND e."payload" ? 'deadline'
        ORDER BY e."created_at" ASC
        LIMIT 1
      ),
      t."deadline"
    ) AS original_deadline
  FROM "tasks" t
  ORDER BY t."chore_id", t."cycle_number" ASC, t."created_at" ASC
) AS first_instance
WHERE first_instance."chore_id" = c."id";
