-- Records the live definitions of auth.uid() and public.log_task_change().
--
-- Until now they existed only as a patch that deleteUser() ran on every user deletion. That patch also
-- reset log_task_change() to "search_path = public", undoing the hardening made after the Dec 2026 incident.
-- The bodies are copied unchanged from production (28 Dec 2026), so production behaves the same after this.
--
-- Apply with: psql -v ON_ERROR_STOP=1 -1 -f <this file>
-- Safe to run more than once, and before or after 20261228000000_incident_security_hardening.sql.

-- Returns NULL instead of failing when the token's subject is not a UUID.
CREATE OR REPLACE FUNCTION auth.uid()
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE
AS $function$
        DECLARE
          sub_str text;
        BEGIN
          sub_str := current_setting('request.jwt.claim.sub', true);
          IF sub_str IS NULL OR sub_str = '' THEN
            RETURN NULL;
          END IF;
          IF sub_str ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
            RETURN sub_str::uuid;
          ELSE
            RETURN NULL;
          END IF;
        END;
        $function$;

-- Writes task_history for every task insert and update (trigger trg_log_task_change).
CREATE OR REPLACE FUNCTION public.log_task_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'auth'
AS $function$
        DECLARE
          actor uuid := COALESCE(NEW.updated_by, auth.uid());
          parts text[] := ARRAY[]::text[];
          temp_name text;
        BEGIN
          -- Verify actor exists in profiles to prevent FK constraint violations
          IF actor IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = actor) THEN
            actor := NULL;
          END IF;

          IF TG_OP = 'INSERT' THEN
            INSERT INTO public.task_history(task_id, old_status, new_status, updated_by, comment)
            VALUES (NEW.id, NULL, NEW.status, actor, 'created');
            RETURN NEW;
          END IF;

          IF OLD.status IS DISTINCT FROM NEW.status THEN
            INSERT INTO public.task_history(task_id, old_status, new_status, updated_by, comment)
            VALUES (NEW.id, OLD.status, NEW.status, actor, NULL);
          END IF;

          IF OLD.task_name IS DISTINCT FROM NEW.task_name THEN
            parts := array_append(parts, format('name → %s', NEW.task_name));
          END IF;
          
          IF OLD.assigned_to IS DISTINCT FROM NEW.assigned_to THEN
            IF NEW.assigned_to IS NULL THEN
              parts := array_append(parts, 'assignee → unassigned');
            ELSE
              SELECT display_name INTO temp_name FROM public.profiles WHERE id = NEW.assigned_to;
              parts := array_append(parts, format('assignee → %s', COALESCE(temp_name, 'unknown')));
            END IF;
          END IF;

          IF OLD.priority IS DISTINCT FROM NEW.priority THEN
            parts := array_append(parts, format('priority %s → %s', OLD.priority, NEW.priority));
          END IF;
          
          IF OLD.due_date IS DISTINCT FROM NEW.due_date THEN
            parts := array_append(parts, format('due %s → %s', COALESCE(OLD.due_date::text,'—'), COALESCE(NEW.due_date::text,'—')));
          END IF;
          
          IF OLD.reviewer IS DISTINCT FROM NEW.reviewer THEN
            IF NEW.reviewer IS NULL THEN
              parts := array_append(parts, 'reviewer → none');
            ELSE
              SELECT display_name INTO temp_name FROM public.profiles WHERE id = NEW.reviewer;
              parts := array_append(parts, format('reviewer → %s', COALESCE(temp_name, 'unknown')));
            END IF;
          END IF;

          IF array_length(parts,1) IS NOT NULL THEN
            INSERT INTO public.task_history(task_id, old_status, new_status, updated_by, comment)
            VALUES (NEW.id, OLD.status, NEW.status, actor, array_to_string(parts, '; '));
          END IF;

          RETURN NEW;
        END;
        $function$;

-- Trigger-only function: nobody needs to call it directly.
REVOKE EXECUTE ON FUNCTION public.log_task_change() FROM PUBLIC, anon, authenticated;
