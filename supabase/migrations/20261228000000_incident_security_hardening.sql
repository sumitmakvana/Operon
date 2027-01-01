-- Security hardening after the 23-25 Dec 2026 incident.
--   1. Puts the hardening applied by hand in production under version control.
--   2. Turns on row-level security for public.notifications.
--   3. Gives the app back three functions the hardening locked it out of.
--
-- Apply with: psql -v ON_ERROR_STOP=1 -1 -f <this file>   (single transaction; any error rolls back all)
-- Safe to run more than once. Deletes no data.

SET LOCAL lock_timeout = '5s';

-- ---------------------------------------------------------------------------
-- 1. The six critical functions: reject callers with no identity, then require admin
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.capture_config_payload()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'admin required';
  END IF;
  RETURN jsonb_build_object(
    'version', 1,
    'captured_at', now(),
    'work_item_types',       COALESCE((SELECT jsonb_agg(to_jsonb(t))  FROM public.work_item_types t), '[]'::jsonb),
    'work_item_statuses',    COALESCE((SELECT jsonb_agg(to_jsonb(s))  FROM public.work_item_statuses s), '[]'::jsonb),
    'work_item_transitions', COALESCE((SELECT jsonb_agg(to_jsonb(tr)) FROM public.work_item_transitions tr), '[]'::jsonb),
    'work_item_field_defs',  COALESCE((SELECT jsonb_agg(to_jsonb(f))  FROM public.work_item_field_defs f), '[]'::jsonb),
    'approval_chains',       COALESCE((SELECT jsonb_agg(to_jsonb(c))  FROM public.approval_chains c), '[]'::jsonb),
    'approval_steps',        COALESCE((SELECT jsonb_agg(to_jsonb(s))  FROM public.approval_steps s), '[]'::jsonb),
    'org_roles',             COALESCE((SELECT jsonb_agg(to_jsonb(r))  FROM public.org_roles r), '[]'::jsonb),
    'org_role_hierarchy',    COALESCE((SELECT jsonb_agg(to_jsonb(h))  FROM public.org_role_hierarchy h), '[]'::jsonb)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.purge_old_audit_exports(_days integer DEFAULT 365)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public
AS $$
DECLARE n integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'admin required';
  END IF;
  DELETE FROM public.audit_exports
   WHERE created_at < now() - (_days || ' days')::interval;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$;

CREATE OR REPLACE FUNCTION public.purge_old_notifications(_days integer DEFAULT 90)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public
AS $$
DECLARE n integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'admin required';
  END IF;
  DELETE FROM public.notifications
   WHERE created_at < now() - (_days || ' days')::interval
     AND read_at IS NOT NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$;

CREATE OR REPLACE FUNCTION public.purge_old_risk_events(_days integer DEFAULT 180)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public
AS $$
DECLARE n integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'admin required';
  END IF;
  DELETE FROM public.risk_events
   WHERE resolved_at IS NOT NULL
     AND resolved_at < now() - (_days || ' days')::interval;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$;

CREATE OR REPLACE FUNCTION public.purge_old_snapshots(_keep integer DEFAULT 50)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public
AS $$
DECLARE n integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'admin required';
  END IF;
  WITH ranked AS (
    SELECT id, row_number() OVER (ORDER BY created_at DESC) AS rn
      FROM public.config_snapshots
  )
  DELETE FROM public.config_snapshots
   WHERE id IN (SELECT id FROM ranked WHERE rn > _keep);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$;

CREATE OR REPLACE FUNCTION public.purge_old_task_history(_days integer DEFAULT 365)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public
AS $$
DECLARE n integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'admin required';
  END IF;
  DELETE FROM public.task_history
   WHERE created_at < now() - (_days || ' days')::interval;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$;

-- ---------------------------------------------------------------------------
-- 2. carry_task_forward: same body as production, which rejects callers with no identity
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.carry_task_forward(
  _task_id uuid, _to_date date, _reason text DEFAULT 'manager', _expected_version integer DEFAULT NULL)
RETURNS public.tasks LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public
AS $$
DECLARE
  caller uuid := auth.uid();
  t public.tasks;
  is_mgr boolean := public.is_manager_or_admin(caller);
BEGIN
  SELECT * INTO t FROM public.tasks WHERE id = _task_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'task not found';
  END IF;

  IF caller IS NULL OR (NOT is_mgr AND t.assigned_to IS DISTINCT FROM caller) THEN
    RAISE EXCEPTION 'not allowed';
  END IF;

  IF _expected_version IS NOT NULL AND t.version <> _expected_version THEN
    RAISE EXCEPTION 'version conflict' USING ERRCODE = '40001';
  END IF;

  UPDATE public.tasks
     SET due_date = _to_date, updated_by = caller
   WHERE id = _task_id
  RETURNING * INTO t;

  INSERT INTO public.carry_forward_events (task_id, from_date, to_date, reason, created_by)
  VALUES (_task_id, COALESCE(t.due_date, CURRENT_DATE), _to_date, _reason, caller);

  RETURN t;
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. New helper for the notifications INSERT policy: did the caller just assign this task to this user?
--    SECURITY DEFINER because a member who hands a task over can no longer read it.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.can_notify_assignee(_task_id uuid, _user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.tasks t
     WHERE t.id = _task_id
       AND t.assigned_to = _user_id
       AND auth.uid() IN (t.created_by, t.updated_by)
  );
$$;

-- ---------------------------------------------------------------------------
-- 4. search_path of the other functions hardened in production (four of them also include auth there),
--    plus the three re-opened to authenticated in section 5.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  sig text;
  with_auth text[] := ARRAY[
    'public.enforce_task_field_perms()',
    'public.log_task_change()',
    'public.on_approval_decision()',
    'public.on_carry_forward_event()'
  ];
BEGIN
  FOREACH sig IN ARRAY ARRAY[
    'public.decide_task_review(uuid,text,text,uuid)',
    'public.submit_task_for_review(uuid,numeric,text)',
    'public.exec_summary(integer,uuid,uuid,uuid,uuid)',
    'public.install_template(uuid)',
    'public.notify_task_blocked(uuid,text)',
    'public.record_export(text,jsonb,integer)',
    'public.enforce_review_locks()',
    'public.enforce_task_field_perms()',
    'public.handle_new_user()',
    'public.log_task_change()',
    'public.on_approval_decision()',
    'public.on_carry_forward_event()',
    'public.on_comment_mention()',
    'public.set_task_code()',
    'public.sync_primary_reviewer()',
    'public.sync_user_roles_to_org_roles()',
    -- new in this migration
    'public.is_request_approver(uuid,uuid)',
    'public.snapshot_config(text,text)',
    'public.restore_config(uuid)'
  ] LOOP
    IF to_regprocedure(sig) IS NULL THEN
      RAISE WARNING 'search_path: % does not exist here, skipped', sig;
    ELSE
      EXECUTE format('ALTER FUNCTION %s SET search_path = pg_catalog, public%s', to_regprocedure(sig),
                     CASE WHEN sig = ANY (with_auth) THEN ', auth' ELSE '' END);
    END IF;
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 5. EXECUTE permissions. Each function is revoked from everyone, then granted to exactly the roles listed.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  r record;
  fn regprocedure;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    -- admin only
    ('public.capture_config_payload()',                    'admin'),
    ('public.purge_old_audit_exports(integer)',            'admin'),
    ('public.purge_old_notifications(integer)',            'admin'),
    ('public.purge_old_risk_events(integer)',              'admin'),
    ('public.purge_old_snapshots(integer)',                'admin'),
    ('public.purge_old_task_history(integer)',             'admin'),
    -- server jobs
    ('public.adoption_rollup(date)',                       'admin, service_role'),
    ('public.detect_risks()',                              'admin, service_role'),
    ('public.generate_nudges()',                           'admin, service_role'),
    ('public.generate_planning_suggestions(date)',         'admin, service_role'),
    ('public.has_org_role(uuid,text)',                     'admin, service_role'),
    ('public.manager_visible_team_ids(uuid)',              'admin, service_role'),
    -- RE-OPENED to authenticated: RLS policies and the config screens call these as the signed-in user
    ('public.is_request_approver(uuid,uuid)',              'authenticated, admin, service_role'),
    ('public.snapshot_config(text,text)',                  'authenticated, admin, service_role'),
    ('public.restore_config(uuid)',                        'authenticated, admin, service_role'),
    -- signed-in users
    ('public.carry_task_forward(uuid,date,text,integer)',  'authenticated, admin, manager, member, service_role'),
    ('public.exec_summary(integer,uuid,uuid,uuid,uuid)',   'authenticated, admin, manager, member, service_role'),
    ('public.has_role(uuid,public.app_role)',              'authenticated, admin, manager, member, service_role'),
    ('public.install_template(uuid)',                      'authenticated, admin, manager, member, service_role'),
    ('public.is_manager_or_admin(uuid)',                   'authenticated, admin, manager, member, service_role'),
    ('public.notify_task_blocked(uuid,text)',              'authenticated, admin, manager, member, service_role'),
    ('public.record_export(text,jsonb,integer)',           'authenticated, admin, manager, member, service_role'),
    ('public.decide_task_review(uuid,text,text,uuid)',     'authenticated, service_role'),
    ('public.submit_task_for_review(uuid,numeric,text)',   'authenticated, service_role'),
    ('public.log_review_hours(uuid,numeric,text)',         'authenticated, service_role'),
    ('public.reassign_task(uuid,uuid)',                    'authenticated, service_role'),
    ('public.set_task_reviewers(uuid,uuid[])',             'authenticated, service_role'),
    ('public.visible_task_ids()',                          'authenticated'),
    ('public.can_notify_assignee(uuid,uuid)',              'authenticated'),
    -- owner only: internal helpers and trigger functions (triggers keep firing without EXECUTE)
    ('public.bump_user_streak(uuid)',                      NULL),
    ('public.can_see_task(uuid)',                          NULL),
    ('public.ensure_user_profile(uuid,text,text)',         NULL),
    ('public.enforce_review_locks()',                      NULL),
    ('public.enforce_task_field_perms()',                  NULL),
    ('public.handle_new_user()',                           NULL),
    ('public.log_task_change()',                           NULL),
    ('public.on_approval_decision()',                      NULL),
    ('public.on_carry_forward_event()',                    NULL),
    ('public.on_comment_mention()',                        NULL),
    ('public.on_eod_streak()',                             NULL),
    ('public.on_task_completed_streak()',                  NULL),
    ('public.propagate_project_rename()',                  NULL),
    ('public.propagate_project_rename_legacy()',           NULL),
    ('public.set_task_code()',                             NULL),
    ('public.sync_legacy_reviewer()',                      NULL),
    ('public.sync_primary_reviewer()',                     NULL),
    ('public.sync_user_roles_to_org_roles()',              NULL)
  ) AS v(sig, grantees) LOOP
    fn := to_regprocedure(r.sig);
    IF fn IS NULL THEN
      RAISE WARNING 'grants: % does not exist here, skipped', r.sig;
      CONTINUE;
    END IF;
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, admin, manager, member, service_role', fn);
    IF r.grantees IS NOT NULL THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO %s', fn, r.grantees);
    END IF;
  END LOOP;
END $$;

-- pg_cron: only the owner may schedule, change or remove jobs. Existing jobs are not touched.
DO $$
BEGIN
  IF to_regnamespace('cron') IS NOT NULL THEN
    REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA cron
      FROM PUBLIC, anon, authenticated, admin, manager, member, service_role;
  END IF;
END $$;

-- anon needs no direct access to tables. Production already has the table part; no earlier migration recorded it.
REVOKE ALL ON ALL TABLES    IN SCHEMA public FROM PUBLIC, anon;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC, anon;

-- ---------------------------------------------------------------------------
-- 6. Row-level security on notifications
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS notifications_read_own ON public.notifications;
CREATE POLICY notifications_read_own ON public.notifications
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS notifications_update_own ON public.notifications;
CREATE POLICY notifications_update_own ON public.notifications
  FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

-- Own rows, managers and admins as before. New: "task assigned" notices to the person the caller just assigned.
DROP POLICY IF EXISTS notifications_insert_self_or_manager ON public.notifications;
CREATE POLICY notifications_insert_self_or_manager ON public.notifications
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    OR (SELECT public.is_manager_or_admin(auth.uid()))
    OR (type = 'task_assigned' AND public.can_notify_assignee(task_id, user_id))
  );

-- No DELETE policy: no user-facing code deletes notifications. RLS does not cover TRUNCATE, so revoke that too.
REVOKE DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.notifications FROM authenticated;

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- 7. Checks: any failure rolls the whole migration back
-- ---------------------------------------------------------------------------
DO $$
DECLARE bad text;
BEGIN
  SELECT string_agg(p.oid::regprocedure::text, ', ') INTO bad
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE p.prosecdef AND n.nspname NOT IN ('pg_catalog', 'information_schema')
     AND has_function_privilege('anon', p.oid, 'EXECUTE');
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'anon can still execute SECURITY DEFINER functions: %', bad;
  END IF;

  SELECT string_agg(p.oid::regprocedure::text, ', ') INTO bad
    FROM pg_proc p
   WHERE p.pronamespace = 'public'::regnamespace
     AND (p.proname LIKE 'purge\_old\_%' OR p.proname = 'capture_config_payload')
     AND (has_function_privilege('authenticated', p.oid, 'EXECUTE')
       OR has_function_privilege('service_role', p.oid, 'EXECUTE'));
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'admin-only functions are still too open: %', bad;
  END IF;

  SELECT string_agg(c.oid::regclass::text, ', ') INTO bad
    FROM pg_class c
   WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p', 'v', 'm')
     AND has_table_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE');
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'anon still has access to tables: %', bad;
  END IF;

  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.notifications'::regclass) THEN
    RAISE EXCEPTION 'row-level security is off on public.notifications';
  END IF;
END $$;
