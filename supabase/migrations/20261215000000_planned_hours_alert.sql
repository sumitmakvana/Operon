-- Planned-hours alert + 5-minute auto-pause.
--
--   planned_alert_at : the moment worked time reached planned_hours in the running session.
--                      NOT NULL = alert has fired and is waiting for a response.
--   auto_pause_at    : when the server pauses the timer if nobody responded.
--   task_worklogs.ended_by : how a session ended ('manual', 'completed', 'auto-pause', ...).
--
-- The alert state only has meaning for one running session, so a trigger clears it on every path
-- that stops or restarts the timer, or edits the plan (pause, resume, switch task, complete,
-- carry forward, send for review, plan edit). No application path needs to remember to do it.

ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS planned_alert_at timestamptz,
  ADD COLUMN IF NOT EXISTS auto_pause_at timestamptz;

ALTER TABLE public.task_worklogs
  ADD COLUMN IF NOT EXISTS ended_by text;

CREATE OR REPLACE FUNCTION public.tasks_reset_planned_alert()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.started_at IS NULL
     OR NEW.started_at IS DISTINCT FROM OLD.started_at
     OR NEW.planned_hours IS DISTINCT FROM OLD.planned_hours
     OR NEW.status IS DISTINCT FROM OLD.status THEN
    -- A claim sets started_at/planned_hours/status unchanged, so it is never reset by itself.
    IF NEW.planned_alert_at IS NOT DISTINCT FROM OLD.planned_alert_at THEN
      NEW.planned_alert_at := NULL;
      NEW.auto_pause_at := NULL;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_tasks_planned_alert_reset ON public.tasks;
CREATE TRIGGER trg_tasks_planned_alert_reset
BEFORE UPDATE ON public.tasks
FOR EACH ROW EXECUTE FUNCTION public.tasks_reset_planned_alert();

-- Sweeper lookups: only rows with a running timer.
CREATE INDEX IF NOT EXISTS idx_tasks_running_timer
  ON public.tasks (auto_pause_at)
  WHERE started_at IS NOT NULL;
