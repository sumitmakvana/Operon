The SQL is WRONG if:
- open/completed uses tasks.done instead of status
- overdue lacks status <> 'Completed' or uses CURRENT_DATE/now() instead of the IST date
- a child table (EOD, worklogs, history, reviews, reviewers, carry_forward_events) is joined to tasks and tasks hours or COUNT(*) are summed without pre-aggregation/DISTINCT
- period hours come from tasks.actual_hours, not task_eod_submissions by submission_date; or task_worklogs.logged_hours is used
- "completed in <period>" uses only tasks.completed_at, no task_history fallback
- leave totals include wfh or non-approved rows (unless asked) or use end_date-start_date
- client from tasks.client, project from tasks.project_name, or team_id/sprint_week used
- profiles.email selected; member rankings include is_active=false
- a ratio is AVG of ratios or includes planned_hours=0
