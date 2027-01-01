-- Rules for "today's load" (Team Capacity), edited in Settings > Operations by managers and admins.
-- New columns on the single work_settings row; its existing row-level security already limits UPDATE to
-- managers and admins. Additive and idempotent: the defaults are the values the app uses without them.

ALTER TABLE public.work_settings
  ADD COLUMN IF NOT EXISTS load_full_from_pct        integer NOT NULL DEFAULT 80,
  ADD COLUMN IF NOT EXISTS load_overloaded_above_pct integer NOT NULL DEFAULT 100,
  ADD COLUMN IF NOT EXISTS default_task_hours        numeric NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS count_late_unstarted      boolean NOT NULL DEFAULT false;

ALTER TABLE public.work_settings DROP CONSTRAINT IF EXISTS work_settings_load_rules_check;
ALTER TABLE public.work_settings ADD CONSTRAINT work_settings_load_rules_check CHECK (
  load_full_from_pct BETWEEN 1 AND load_overloaded_above_pct
  AND load_overloaded_above_pct <= 300
  AND default_task_hours BETWEEN 0 AND 24
);

NOTIFY pgrst, 'reload schema';
