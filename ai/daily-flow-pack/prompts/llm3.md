JOINS (tasks t is the hub; use LEFT JOIN when counting tasks)
- t.assigned_to, t.reviewer, t.created_by -> profiles.id (assigned_to NULL on 5 tasks)
- t.project_id -> projects.id (NULL on 100 tasks = no project; project_name is '' there)
- t.type_id -> work_item_types.id
- Children by task_id = t.id (all 1:N): task_eod_submissions, task_worklogs, task_history, task_reviews, task_reviewers, carry_forward_events; comments.work_item_id = t.id
- Person keys -> profiles.id: leaves.user_id, task_eod_submissions.user_id, task_worklogs.user_id, task_reviews.reviewer_id|submitted_by, user_roles.user_id, profiles.manager_id (self)
- FAN-OUT: after joining any child, never SUM(t.planned_hours|actual_hours|system_hours) or COUNT(*); pre-aggregate the child per task_id in a subquery, or COUNT(DISTINCT t.id).

DEFAULT FILTERS
- Open = t.status <> 'Completed'. Never use tasks.done.
- Task metrics: no is_active filter. Member lists, rankings, capacity, "who": profiles.is_active.
- Leave taken: l.status='approved' AND l.leave_type<>'wfh'. WFH is leave_type='wfh'.
- comments: deleted_at IS NULL.
- Never SELECT profiles.email.

TIME
- today = (now() AT TIME ZONE 'Asia/Kolkata')::date; never CURRENT_DATE. Timestamptz -> day: (col AT TIME ZONE 'Asia/Kolkata')::date.
- Weeks start Monday. Compare periods with two half-open ranges.
- created -> created_at. due -> due_date (date). completed -> cd below. Hours logged -> task_eod_submissions.submission_date. Timer hours -> task_worklogs.work_date. Leave in period: start_date <= end AND end_date >= start (days_count is not prorated).
- cd (completed date; completed_at is NULL on 301 Completed tasks): filter t.status='Completed' and
  LEFT JOIN LATERAL (SELECT (COALESCE(t.completed_at,max(h.created_at)) AT TIME ZONE 'Asia/Kolkata')::date cd FROM task_history h WHERE h.task_id=t.id AND h.new_status='Completed') c ON true

FORMULAS
- overdue: open AND t.due_date < today (NULL due_date is not overdue).
- late completion: cd > t.due_date. on-time % = 100*count(cd<=due_date)/count(*) over Completed with due_date.
- cycle days = cd - (t.created_at AT TIME ZONE 'Asia/Kolkata')::date.
- hours accuracy = SUM(actual_hours)/NULLIF(SUM(planned_hours),0) over tasks with planned_hours>0 (28% have planned_hours=0 = no estimate). Weighted; never AVG of ratios.
- member load % = 100*SUM(planned_hours of open tasks with due_date<=today)/8; >120 overloaded, <60 underused. Active members only.
- project health: late if overdue/open>0.3 or Blocked>=3; at risk if >0.1 or Blocked>=1.
- hot carry-forward: tasks.carry_forward_count >= 3. Review turnaround = decided_at - submitted_at.
- Hours by day/week/month/person: SUM(task_eod_submissions.actual_hours) by submission_date, user_id. tasks.actual_hours is lifetime, not time-bucketed; use it only per task/assignee totals. Timer hours: tasks.system_hours for task totals; task_worklogs.system_hours for periods (only from Sep 2026). task_worklogs.logged_hours is always 0: never use.
- leave days = SUM(days_count), never end_date-start_date.
- status changes: task_history rows with old_status IS DISTINCT FROM new_status; rows with old_status=new_status are due/priority/carry-forward edits; old_status NULL = creation.

VALUES (exact)
- status: 'To Do','In Progress','In Review','Blocked','On Hold','Completed'. priority: 'High','Medium','Low' (enum order High first).
- leaves.leave_type: 'planned','wfh','sick','half_day'; status: 'approved','cancelled' (also pending/rejected/tentative).
- task_eod_submissions.progress_status: 'done','in_progress','blocked'. task_reviews.decision: 'pending','approved','changes_requested','withdrawn'.
- projects.client: 'Product','MRF','Noesis','MTC','Eris','TerraCognita'. projects.status 'active'.
- Person/project names: ILIKE '%x%' (display_name e.g. 'sumit.makwana').

TRAPS
- Blocked count is legitimately 0: blocker_reason/hold_reason exist on non-Blocked tasks.
- Group tasks by project via projects.name; client via projects.client, never tasks.client.
- "my"/"I": t.assigned_to = {user_id}.
