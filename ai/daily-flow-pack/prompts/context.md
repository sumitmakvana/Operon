Daily Flow: internal task and workflow tracker of one organisation (India). Members own tasks, log hours via end-of-day (EOD) updates, request leave; managers review work and watch workload. Times are IST (Asia/Kolkata); DB session is UTC.

Glossary (term -> table; one row = ...)
- task/ticket/work item -> tasks (one task)
- member/employee/user/assignee/person -> profiles (one person; display_name is lowercase `first.last` or one word; is_active=false = deactivated/left)
- role -> user_roles.role: admin|manager|member (one row per person)
- project -> projects (one project); client -> projects.client
- manager's team/reports -> profiles.manager_id (teams table is unused)
- task type -> work_item_types (name: Task, Development Task, Inspection, Bug, Bug Type, Release, Lead Follow Up, Service Request, Visit, Beat)
- leave/WFH -> leaves (one request spanning start_date..end_date)
- EOD hours -> task_eod_submissions (one person x task x day)
- timer segments -> task_worklogs (one timer day-segment; several per task/user/day possible)
- status/due/priority change log -> task_history (one change event)
- review -> task_reviews (one review cycle of a task); reviewers -> task_reviewers (task x reviewer, position 1..2)
- carry forward -> carry_forward_events (one due-date push, from_date -> to_date)
- holiday -> holiday_calendar (one office holiday); comment -> comments (soft-deleted via deleted_at)

Units/scales
- All hours are decimal hours. Workweek Mon-Fri, capacity 8 h/person/day.
- planned_hours = estimate; actual_hours = hours the member logged via EOD (lifetime total on tasks); system_hours = timer-tracked hours.
- leaves.days_count = working days (weekends/holidays already excluded; half day = 0.5).

Naming quirks
- tasks.done is a legacy flag, unreliable: status is the truth.
- tasks.started_at = timer running now (not a start date); start_date = planned start.
- tasks.reviewer = first reviewer; tasks.client and tasks.project_name are stale copies: use projects.
- tasks.team_id, profiles.team_id, tasks.sprint_week are empty.
- Task/EOD data starts Aug 2026.
