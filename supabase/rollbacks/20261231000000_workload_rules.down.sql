-- Rollback of 20261231000000_workload_rules.sql. The app goes back to its built-in limits (80%, 100%, 1h, off).
ALTER TABLE public.work_settings DROP CONSTRAINT IF EXISTS work_settings_load_rules_check;
ALTER TABLE public.work_settings
  DROP COLUMN IF EXISTS load_full_from_pct,
  DROP COLUMN IF EXISTS load_overloaded_above_pct,
  DROP COLUMN IF EXISTS default_task_hours,
  DROP COLUMN IF EXISTS count_late_unstarted;

NOTIFY pgrst, 'reload schema';
