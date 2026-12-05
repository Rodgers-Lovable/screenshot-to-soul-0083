-- Planned quarters (1 to 4) for an activity. Quarter dates come from the year's own dates in the app.
CREATE FUNCTION public.quarters_valid(_q smallint[]) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT _q IS NOT NULL AND _q <@ ARRAY[1, 2, 3, 4]::smallint[]
    AND cardinality(_q) = cardinality(ARRAY(SELECT DISTINCT unnest(_q)));
$$;
REVOKE EXECUTE ON FUNCTION public.quarters_valid(smallint[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.quarters_valid(smallint[]) TO authenticated;

ALTER TABLE public.activities
  ADD COLUMN quarters smallint[] NOT NULL DEFAULT '{}',
  ADD CONSTRAINT activities_quarters_valid CHECK (public.quarters_valid(quarters));

-- Same as before, but copied activities keep their quarters.
CREATE OR REPLACE FUNCTION public.create_workplan_year(
  _study_id uuid, _name text, _start_date date, _end_date date,
  _fx_rate numeric, _currency text, _copy_from_period_id text DEFAULT NULL,
  _copy_budget_lines boolean DEFAULT false
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id text := gen_random_uuid()::text; _project text := ''; _cur text := upper(btrim(coalesce(_currency, 'KES')));
        _n_obj int := 0; _n_out int := 0; _n_act int := 0; _n_ind int := 0; _n_res int := 0; _n_site int := 0;
        _n_line int := 0; _n_ev int := 0;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_study_admin(_study_id) THEN
    RAISE EXCEPTION 'Only study admins can create a year';
  END IF;
  IF coalesce(_copy_budget_lines, false) AND _copy_from_period_id IS NULL THEN
    RAISE EXCEPTION 'Choose a year to copy budget lines from';
  END IF;
  -- One year change at a time per study, so overlap checks cannot race.
  PERFORM 1 FROM public.studies WHERE id = _study_id FOR UPDATE;
  PERFORM public.check_year_fields(_study_id, NULL, _name, _start_date, _end_date, _fx_rate, _cur);

  IF _copy_from_period_id IS NOT NULL THEN
    SELECT project_name INTO _project FROM public.budget_periods
    WHERE id = _copy_from_period_id AND study_id = _study_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'The year to copy from is not in this study'; END IF;
  ELSE
    SELECT project_name INTO _project FROM public.budget_periods
    WHERE study_id = _study_id ORDER BY start_date DESC LIMIT 1;
  END IF;

  INSERT INTO public.budget_periods(id, study_id, project_name, name, start_date, end_date, fx_rate, currency, status, copied_from_id)
  VALUES (_id, _study_id, coalesce(_project, ''), btrim(_name), _start_date::text, _end_date::text, _fx_rate, _cur, 'open', _copy_from_period_id);

  IF _copy_from_period_id IS NOT NULL THEN
    INSERT INTO public.objectives(id, study_id, period_id, code, title, sort_order, copied_from_id)
    SELECT gen_random_uuid()::text, o.study_id, _id, o.code, o.title, o.sort_order, o.id
    FROM public.objectives o WHERE o.study_id = _study_id AND o.period_id = _copy_from_period_id;
    GET DIAGNOSTICS _n_obj = ROW_COUNT;

    INSERT INTO public.outcomes(id, study_id, objective_id, code, title, sort_order, copied_from_id)
    SELECT gen_random_uuid()::text, oc.study_id, no.id, oc.code, oc.title, oc.sort_order, oc.id
    FROM public.outcomes oc
    JOIN public.objectives no ON no.copied_from_id = oc.objective_id AND no.study_id = _study_id AND no.period_id = _id
    WHERE oc.study_id = _study_id;
    GET DIAGNOSTICS _n_out = ROW_COUNT;

    INSERT INTO public.activities(id, study_id, outcome_id, code, title, kind, output, means_of_verification,
      frequency_label, repeat_every, repeat_unit, notes, quarters, sort_order, copied_from_id)
    SELECT gen_random_uuid()::text, a.study_id, nc.id, a.code, a.title, a.kind, a.output, a.means_of_verification,
      a.frequency_label, a.repeat_every, a.repeat_unit, a.notes, a.quarters, a.sort_order, a.id
    FROM public.activities a
    JOIN public.outcomes nc ON nc.copied_from_id = a.outcome_id AND nc.study_id = _study_id
    JOIN public.objectives no ON no.id = nc.objective_id AND no.study_id = _study_id AND no.period_id = _id
    WHERE a.study_id = _study_id;
    GET DIAGNOSTICS _n_act = ROW_COUNT;

    INSERT INTO public.activity_indicators(id, study_id, activity_id, name, target, sort_order, copied_from_id)
    SELECT gen_random_uuid()::text, i.study_id, na.id, i.name, i.target, i.sort_order, i.id
    FROM public.activity_indicators i
    JOIN public.activities na ON na.copied_from_id = i.activity_id AND na.study_id = _study_id
    JOIN public.outcomes nc ON nc.id = na.outcome_id AND nc.study_id = _study_id
    JOIN public.objectives no ON no.id = nc.objective_id AND no.study_id = _study_id AND no.period_id = _id
    WHERE i.study_id = _study_id;
    GET DIAGNOSTICS _n_ind = ROW_COUNT;

    INSERT INTO public.activity_responsibles(id, study_id, activity_id, name, user_id, sort_order)
    SELECT gen_random_uuid()::text, r.study_id, na.id, r.name,
      CASE WHEN EXISTS (SELECT 1 FROM public.study_members m WHERE m.study_id = r.study_id AND m.user_id = r.user_id)
           THEN r.user_id END,
      r.sort_order
    FROM public.activity_responsibles r
    JOIN public.activities na ON na.copied_from_id = r.activity_id AND na.study_id = _study_id
    JOIN public.outcomes nc ON nc.id = na.outcome_id AND nc.study_id = _study_id
    JOIN public.objectives no ON no.id = nc.objective_id AND no.study_id = _study_id AND no.period_id = _id
    WHERE r.study_id = _study_id;
    GET DIAGNOSTICS _n_res = ROW_COUNT;

    INSERT INTO public.activity_sites(study_id, activity_id, site_id)
    SELECT s.study_id, na.id, s.site_id
    FROM public.activity_sites s
    JOIN public.sites st ON st.id = s.site_id AND st.study_id = s.study_id AND st.archived_at IS NULL
    JOIN public.activities na ON na.copied_from_id = s.activity_id AND na.study_id = _study_id AND na.kind = 'site'
    JOIN public.outcomes nc ON nc.id = na.outcome_id AND nc.study_id = _study_id
    JOIN public.objectives no ON no.id = nc.objective_id AND no.study_id = _study_id AND no.period_id = _id
    WHERE s.study_id = _study_id;
    GET DIAGNOSTICS _n_site = ROW_COUNT;

    IF _copy_budget_lines THEN
      INSERT INTO public.budget_lines(id, study_id, activity_id, group_label, description, quantity, quantity_unit,
        unit_cost_cents, duration, duration_unit, occurrences, justification, cost_category,
        finance_posted_cents, sort_order, copied_from_id)
      SELECT gen_random_uuid()::text, l.study_id, na.id, l.group_label, l.description, l.quantity, l.quantity_unit,
        l.unit_cost_cents, l.duration, l.duration_unit, l.occurrences, l.justification, l.cost_category,
        NULL, l.sort_order, l.id
      FROM public.budget_lines l
      JOIN public.activities na ON na.copied_from_id = l.activity_id AND na.study_id = _study_id
      JOIN public.outcomes nc ON nc.id = na.outcome_id AND nc.study_id = _study_id
      JOIN public.objectives no ON no.id = nc.objective_id AND no.study_id = _study_id AND no.period_id = _id
      WHERE l.study_id = _study_id;
      GET DIAGNOSTICS _n_line = ROW_COUNT;

      INSERT INTO public.budget_events(id, study_id, line_id, sequence, title, status)
      SELECT gen_random_uuid()::text, nl.study_id, nl.id, s.n,
        CASE WHEN nl.occurrences = 1 THEN nl.description
             ELSE nl.description || ' – occurrence ' || s.n || ' of ' || nl.occurrences END,
        'planned'
      FROM public.budget_lines nl
      JOIN public.activities na ON na.id = nl.activity_id AND na.study_id = nl.study_id
      JOIN public.outcomes nc ON nc.id = na.outcome_id AND nc.study_id = na.study_id
      JOIN public.objectives no ON no.id = nc.objective_id AND no.study_id = nc.study_id AND no.period_id = _id
      CROSS JOIN LATERAL generate_series(1, nl.occurrences) AS s(n)
      WHERE nl.study_id = _study_id;
      GET DIAGNOSTICS _n_ev = ROW_COUNT;
    END IF;
  END IF;

  PERFORM public.audit_entry(_study_id, 'period', _id, '(created)', NULL, btrim(_name));
  IF _copy_from_period_id IS NOT NULL THEN
    PERFORM public.audit_entry(_study_id, 'period', _id, 'copied_from_id', NULL, _copy_from_period_id);
    PERFORM public.audit_entry(_study_id, 'period', _id, '(copied)', NULL,
      format('%s objectives, %s outcomes, %s activities, %s indicators, %s responsible, %s sites, %s budget lines, %s planned events',
        _n_obj, _n_out, _n_act, _n_ind, _n_res, _n_site, _n_line, _n_ev));
  END IF;
  RETURN _id;
END $$;

REVOKE EXECUTE ON FUNCTION public.create_workplan_year(uuid, text, date, date, numeric, text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_workplan_year(uuid, text, date, date, numeric, text, text, boolean) TO authenticated;
