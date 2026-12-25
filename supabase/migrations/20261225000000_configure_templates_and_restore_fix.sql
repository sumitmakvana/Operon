-- Fixes for the /configure screen. Safe to run more than once.
--
-- 1. Four industry templates used the status category 'review', which
--    work_item_statuses rejects, so they could not be installed.
-- 2. Reinstalling a template created a second copy of each approval chain.
-- 3. restore_config() captured workflows, approval chains and role hierarchy
--    in snapshots but never restored them.

UPDATE public.template_components
   SET payload = jsonb_set(payload, '{category}', '"in_progress"')
 WHERE component_kind = 'status' AND payload->>'category' = 'review';

CREATE OR REPLACE FUNCTION public.install_template(_template_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  caller uuid := auth.uid();
  tpl public.industry_templates;
  comp record;
  refs jsonb := '{}'::jsonb;
  new_id uuid;
  type_id_local uuid;
  chain_id_local uuid;
BEGIN
  IF NOT public.has_role(caller,'admin') THEN
    RAISE EXCEPTION 'admin required';
  END IF;
  SELECT * INTO tpl FROM public.industry_templates WHERE id = _template_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'template not found'; END IF;

  PERFORM public.snapshot_config('Auto: before installing '||tpl.name, 'pre_install');

  FOR comp IN
    SELECT * FROM public.template_components
     WHERE template_id = _template_id ORDER BY apply_order, created_at
  LOOP
    CASE comp.component_kind
      WHEN 'work_item_type' THEN
        INSERT INTO public.work_item_types(key,name,icon,color,description,sort_order,id_prefix)
        VALUES (comp.payload->>'key',
                COALESCE(comp.payload->>'name', comp.payload->>'label'),
                comp.payload->>'icon', comp.payload->>'color',
                comp.payload->>'description',
                COALESCE((comp.payload->>'sort_order')::int,100),
                comp.payload->>'id_prefix')
        ON CONFLICT (key) DO UPDATE SET
          name = COALESCE(EXCLUDED.name, public.work_item_types.name),
          icon = COALESCE(EXCLUDED.icon, public.work_item_types.icon),
          color = COALESCE(EXCLUDED.color, public.work_item_types.color),
          description = COALESCE(EXCLUDED.description, public.work_item_types.description),
          id_prefix = COALESCE(EXCLUDED.id_prefix, public.work_item_types.id_prefix)
        RETURNING id INTO new_id;
        refs := refs || jsonb_build_object(comp.payload->>'ref', new_id::text);

      WHEN 'status' THEN
        type_id_local := (refs->>(comp.payload->>'type_ref'))::uuid;
        IF type_id_local IS NULL THEN CONTINUE; END IF;
        INSERT INTO public.work_item_statuses(type_id,key,label,category,color,sort_order,is_initial,is_terminal)
        VALUES (type_id_local, comp.payload->>'key', comp.payload->>'label',
                comp.payload->>'category', comp.payload->>'color',
                COALESCE((comp.payload->>'sort_order')::int,0),
                COALESCE((comp.payload->>'is_initial')::bool,false),
                COALESCE((comp.payload->>'is_terminal')::bool,false))
        ON CONFLICT (type_id,key) DO UPDATE SET label=EXCLUDED.label
        RETURNING id INTO new_id;
        refs := refs || jsonb_build_object(comp.payload->>'ref', new_id::text);

      WHEN 'field_def' THEN
        type_id_local := (refs->>(comp.payload->>'type_ref'))::uuid;
        IF type_id_local IS NULL THEN CONTINUE; END IF;
        INSERT INTO public.work_item_field_defs(type_id,key,label,data_type,required,options,validation,sort_order,required_for_completion)
        VALUES (type_id_local, comp.payload->>'key', comp.payload->>'label',
                comp.payload->>'data_type',
                COALESCE((comp.payload->>'required')::bool,false),
                COALESCE(comp.payload->'options','[]'::jsonb),
                COALESCE(comp.payload->'validation','{}'::jsonb),
                COALESCE((comp.payload->>'sort_order')::int,0),
                COALESCE((comp.payload->>'required_for_completion')::bool,false))
        ON CONFLICT (type_id,key) DO UPDATE SET
          label=EXCLUDED.label, data_type=EXCLUDED.data_type,
          required=EXCLUDED.required, required_for_completion=EXCLUDED.required_for_completion;

      WHEN 'transition' THEN
        type_id_local := (refs->>(comp.payload->>'type_ref'))::uuid;
        IF type_id_local IS NULL THEN CONTINUE; END IF;
        INSERT INTO public.work_item_transitions(type_id,from_status_id,to_status_id,label,sort_order,guard_expr,required_role_key)
        VALUES (type_id_local,
                NULLIF(refs->>(comp.payload->>'from_ref'),'')::uuid,
                (refs->>(comp.payload->>'to_ref'))::uuid,
                comp.payload->>'label',
                COALESCE((comp.payload->>'sort_order')::int,0),
                COALESCE(comp.payload->'guard_expr','{}'::jsonb),
                comp.payload->>'required_role_key')
        ON CONFLICT DO NOTHING;

      WHEN 'org_role' THEN
        INSERT INTO public.org_roles(key,label,description,sort_order)
        VALUES (comp.payload->>'key', comp.payload->>'label',
                comp.payload->>'description',
                COALESCE((comp.payload->>'sort_order')::int,100))
        ON CONFLICT (key) DO UPDATE SET label=EXCLUDED.label;

      WHEN 'approval_chain' THEN
        type_id_local := (refs->>(comp.payload->>'type_ref'))::uuid;
        IF type_id_local IS NULL THEN CONTINUE; END IF;
        SELECT id INTO new_id FROM public.approval_chains
         WHERE type_id = type_id_local AND name = comp.payload->>'name'
         ORDER BY created_at LIMIT 1;
        IF new_id IS NULL THEN
          INSERT INTO public.approval_chains(type_id,name,description)
          VALUES (type_id_local, comp.payload->>'name', comp.payload->>'description')
          RETURNING id INTO new_id;
        END IF;
        refs := refs || jsonb_build_object(comp.payload->>'ref', new_id::text);

      WHEN 'approval_step' THEN
        chain_id_local := (refs->>(comp.payload->>'chain_ref'))::uuid;
        IF chain_id_local IS NULL THEN CONTINUE; END IF;
        INSERT INTO public.approval_steps(chain_id,step_order,name,approver_mode,approver_role_key,required_count,allow_self)
        VALUES (chain_id_local,
                COALESCE((comp.payload->>'step_order')::int,1),
                comp.payload->>'name',
                COALESCE(comp.payload->>'approver_mode','role'),
                comp.payload->>'approver_role_key',
                COALESCE((comp.payload->>'required_count')::int,1),
                COALESCE((comp.payload->>'allow_self')::bool,false))
        ON CONFLICT (chain_id,step_order) DO UPDATE SET
          name=EXCLUDED.name, approver_mode=EXCLUDED.approver_mode,
          approver_role_key=EXCLUDED.approver_role_key;

      ELSE NULL;
    END CASE;
  END LOOP;

  UPDATE public.industry_templates
     SET is_installed = true, installed_at = now(), installed_by = caller
   WHERE id = _template_id;
  RETURN _template_id;
END $function$;

-- Restore is an upsert: it brings back and overwrites what the snapshot holds,
-- and does not delete configuration added after the snapshot.
CREATE OR REPLACE FUNCTION public.restore_config(_snapshot_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  snap jsonb;
  rec jsonb;
  type_map jsonb := '{}'::jsonb;    -- snapshot type id   -> current type id
  status_map jsonb := '{}'::jsonb;  -- snapshot status id -> current status id
  chain_map jsonb := '{}'::jsonb;   -- snapshot chain id  -> current chain id
  role_map jsonb := '{}'::jsonb;    -- snapshot role id   -> current role id
  local_id uuid;
  type_id_local uuid;
BEGIN
  IF NOT public.has_role(auth.uid(),'admin') THEN
    RAISE EXCEPTION 'admin required';
  END IF;
  SELECT payload INTO snap FROM public.config_snapshots WHERE id = _snapshot_id;
  IF snap IS NULL THEN RAISE EXCEPTION 'snapshot not found'; END IF;

  -- auto-snapshot current state first
  PERFORM public.snapshot_config('Auto: before restore', 'pre_restore');

  FOR rec IN SELECT * FROM jsonb_array_elements(COALESCE(snap->'org_roles','[]'::jsonb)) LOOP
    INSERT INTO public.org_roles(key,label,description,sort_order,is_system,is_active)
    VALUES (rec->>'key', rec->>'label', rec->>'description',
            COALESCE((rec->>'sort_order')::int,100),
            COALESCE((rec->>'is_system')::bool,false),
            COALESCE((rec->>'is_active')::bool,true))
    ON CONFLICT (key) DO UPDATE SET
      label=EXCLUDED.label, description=EXCLUDED.description,
      sort_order=EXCLUDED.sort_order, is_active=EXCLUDED.is_active
    RETURNING id INTO local_id;
    role_map := role_map || jsonb_build_object(rec->>'id', local_id);
  END LOOP;

  FOR rec IN SELECT * FROM jsonb_array_elements(COALESCE(snap->'org_role_hierarchy','[]'::jsonb)) LOOP
    CONTINUE WHEN role_map->>(rec->>'parent_role_id') IS NULL OR role_map->>(rec->>'child_role_id') IS NULL;
    INSERT INTO public.org_role_hierarchy(parent_role_id, child_role_id)
    VALUES ((role_map->>(rec->>'parent_role_id'))::uuid, (role_map->>(rec->>'child_role_id'))::uuid)
    ON CONFLICT DO NOTHING;
  END LOOP;

  FOR rec IN SELECT * FROM jsonb_array_elements(COALESCE(snap->'work_item_types','[]'::jsonb)) LOOP
    INSERT INTO public.work_item_types(key,name,description,icon,color,sort_order,active,id_prefix)
    VALUES (rec->>'key', rec->>'name', rec->>'description', rec->>'icon', rec->>'color',
            COALESCE((rec->>'sort_order')::int,100),
            COALESCE((rec->>'active')::bool,true),
            rec->>'id_prefix')
    ON CONFLICT (key) DO UPDATE SET
      name=EXCLUDED.name, description=EXCLUDED.description, icon=EXCLUDED.icon,
      color=EXCLUDED.color, sort_order=EXCLUDED.sort_order,
      active=EXCLUDED.active, id_prefix=EXCLUDED.id_prefix
    RETURNING id INTO local_id;
    type_map := type_map || jsonb_build_object(rec->>'id', local_id);
  END LOOP;

  FOR rec IN SELECT * FROM jsonb_array_elements(COALESCE(snap->'work_item_statuses','[]'::jsonb)) LOOP
    type_id_local := (type_map->>(rec->>'type_id'))::uuid;
    CONTINUE WHEN type_id_local IS NULL;
    INSERT INTO public.work_item_statuses(type_id,key,label,category,color,sort_order,is_initial,is_terminal)
    VALUES (type_id_local, rec->>'key', rec->>'label', rec->>'category', rec->>'color',
            COALESCE((rec->>'sort_order')::int,0),
            COALESCE((rec->>'is_initial')::bool,false),
            COALESCE((rec->>'is_terminal')::bool,false))
    ON CONFLICT (type_id,key) DO UPDATE SET
      label=EXCLUDED.label, category=EXCLUDED.category, color=EXCLUDED.color,
      sort_order=EXCLUDED.sort_order, is_initial=EXCLUDED.is_initial,
      is_terminal=EXCLUDED.is_terminal
    RETURNING id INTO local_id;
    status_map := status_map || jsonb_build_object(rec->>'id', local_id);
  END LOOP;

  FOR rec IN SELECT * FROM jsonb_array_elements(COALESCE(snap->'work_item_field_defs','[]'::jsonb)) LOOP
    type_id_local := (type_map->>(rec->>'type_id'))::uuid;
    CONTINUE WHEN type_id_local IS NULL;
    INSERT INTO public.work_item_field_defs(type_id,key,label,data_type,required,options,validation,sort_order,is_active,required_for_completion)
    VALUES (type_id_local, rec->>'key', rec->>'label', rec->>'data_type',
            COALESCE((rec->>'required')::bool,false),
            COALESCE(rec->'options','[]'::jsonb),
            COALESCE(rec->'validation','{}'::jsonb),
            COALESCE((rec->>'sort_order')::int,0),
            COALESCE((rec->>'is_active')::bool,true),
            COALESCE((rec->>'required_for_completion')::bool,false))
    ON CONFLICT (type_id,key) DO UPDATE SET
      label=EXCLUDED.label, data_type=EXCLUDED.data_type, required=EXCLUDED.required,
      options=EXCLUDED.options, validation=EXCLUDED.validation, sort_order=EXCLUDED.sort_order,
      is_active=EXCLUDED.is_active, required_for_completion=EXCLUDED.required_for_completion;
  END LOOP;

  FOR rec IN SELECT * FROM jsonb_array_elements(COALESCE(snap->'work_item_transitions','[]'::jsonb)) LOOP
    type_id_local := (type_map->>(rec->>'type_id'))::uuid;
    CONTINUE WHEN type_id_local IS NULL OR status_map->>(rec->>'to_status_id') IS NULL;
    CONTINUE WHEN rec->>'from_status_id' IS NOT NULL AND status_map->>(rec->>'from_status_id') IS NULL;
    INSERT INTO public.work_item_transitions(type_id,from_status_id,to_status_id,label,sort_order,guard_expr,required_role,required_role_key)
    VALUES (type_id_local,
            (status_map->>(rec->>'from_status_id'))::uuid,
            (status_map->>(rec->>'to_status_id'))::uuid,
            rec->>'label', COALESCE((rec->>'sort_order')::int,0),
            COALESCE(rec->'guard_expr','{}'::jsonb),
            (jsonb_populate_record(NULL::public.work_item_transitions, rec)).required_role,
            rec->>'required_role_key')
    ON CONFLICT (type_id, COALESCE(from_status_id, '00000000-0000-0000-0000-000000000000'::uuid), to_status_id)
    DO UPDATE SET label=EXCLUDED.label, sort_order=EXCLUDED.sort_order, guard_expr=EXCLUDED.guard_expr,
      required_role=EXCLUDED.required_role, required_role_key=EXCLUDED.required_role_key;
  END LOOP;

  FOR rec IN SELECT * FROM jsonb_array_elements(COALESCE(snap->'approval_chains','[]'::jsonb)) LOOP
    type_id_local := (type_map->>(rec->>'type_id'))::uuid;
    CONTINUE WHEN type_id_local IS NULL;
    SELECT id INTO local_id FROM public.approval_chains
     WHERE type_id = type_id_local AND (id = (rec->>'id')::uuid OR name = rec->>'name')
     ORDER BY (id = (rec->>'id')::uuid) DESC LIMIT 1;
    IF local_id IS NULL THEN
      INSERT INTO public.approval_chains(type_id,name,description,is_active)
      VALUES (type_id_local, rec->>'name', rec->>'description', COALESCE((rec->>'is_active')::bool,true))
      RETURNING id INTO local_id;
    ELSE
      UPDATE public.approval_chains
         SET name=rec->>'name', description=rec->>'description', is_active=COALESCE((rec->>'is_active')::bool,true)
       WHERE id = local_id;
    END IF;
    chain_map := chain_map || jsonb_build_object(rec->>'id', local_id);
  END LOOP;

  FOR rec IN SELECT * FROM jsonb_array_elements(COALESCE(snap->'approval_steps','[]'::jsonb)) LOOP
    CONTINUE WHEN chain_map->>(rec->>'chain_id') IS NULL;
    INSERT INTO public.approval_steps(chain_id,step_order,name,approver_mode,approver_role,approver_role_key,approver_user_id,required_count,allow_self)
    VALUES ((chain_map->>(rec->>'chain_id'))::uuid,
            (rec->>'step_order')::int, rec->>'name', rec->>'approver_mode',
            (jsonb_populate_record(NULL::public.approval_steps, rec)).approver_role,
            rec->>'approver_role_key',
            (SELECT id FROM auth.users WHERE id = (rec->>'approver_user_id')::uuid),
            COALESCE((rec->>'required_count')::int,1),
            COALESCE((rec->>'allow_self')::bool,false))
    ON CONFLICT (chain_id,step_order) DO UPDATE SET
      name=EXCLUDED.name, approver_mode=EXCLUDED.approver_mode, approver_role=EXCLUDED.approver_role,
      approver_role_key=EXCLUDED.approver_role_key, approver_user_id=EXCLUDED.approver_user_id,
      required_count=EXCLUDED.required_count, allow_self=EXCLUDED.allow_self;
  END LOOP;
END;
$function$;
