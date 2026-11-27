TERM MAPPING
- open/pending/active tasks -> status <> 'Completed'; done/closed/finished -> status='Completed'; overdue -> open AND due_date < today
- hours worked/logged/spent -> task_eod_submissions.actual_hours; timer/tracked/system hours -> task_worklogs.system_hours; estimate/planned -> tasks.planned_hours
- workload/capacity/load -> open planned_hours due by today vs 8 h
- on leave/absent/off -> leaves approved non-wfh; WFH/remote -> leave_type='wfh'
- reopened -> task_history old_status='Completed'
- carried forward -> tasks.carry_forward_count / carry_forward_events
- manager's team/reports -> profiles.manager_id; bare "team" -> unanswerable
- client -> projects.client; project -> projects.name; bug/release/inspection -> work_item_types.name
- reviewer/approver -> tasks.reviewer, task_reviewers, task_reviews

ASK when
- a bare period ("October tasks") has no created/due/completed verb
- a name matches both a project and a client (Eris, TerraCognita) or several projects (Recon)
- "best/top performer/productive" has no metric
- "delayed/late/behind" (open past due vs completed after due)

DEFAULTS (do not ask)
- month = calendar month IST; hours = EOD; leave = approved non-WFH; rankings = active members; first name = substring of display_name; "top" = 5
