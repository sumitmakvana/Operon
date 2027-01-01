# UI redesign log

Branch `ui-redesign`, started from `operon-prod-v1`. Style and layout only. Not pushed, not deployed.

## Pass rule for every phase
`npm run build` succeeds, and no test fails that did not already fail before the redesign.

## Phase 0 – safety
- New branch created. Baseline: build passes; 1079 tests pass, 36 fail, 47 skipped, **before any change**.
- Before screenshots are in `ui-screenshots/before/` (local only, not committed). They use made-up data; no server or database is contacted.

Tests already failing before the redesign:

```
tests/components/MorningResumePromptModal.test.tsx :: MorningResumePromptModal Component renders morning resume prompt for paused task when user logs in
tests/lib/service-worker.test.ts :: service worker request handling on activate, deletes the old cache (with its stale socket.io/server-function entries) and keeps the new one
tests/lib/service-worker.test.ts :: service worker request handling uses a new cache name so the old polluted cache is dropped on activate
tests/routes/authenticated-layout.test.tsx :: authenticated layout: role reads a search-only change (e.g. switching ?tab=) does not read roles again
tests/routes/authenticated-layout.test.tsx :: authenticated layout: role reads navigating to a different path reuses the session-cached roles
tests/routes/authenticated-layout.test.tsx :: authenticated layout: role reads one page load = one user_roles read, shared with the components rendered below it
tests/routes/authenticated-layout.test.tsx :: authenticated layout: the gate still works a manager can open a manager-only page
tests/routes/authenticated-layout.test.tsx :: authenticated layout: the gate still works a manager demoted (role cache invalidated) is stopped on the very next path
tests/routes/authenticated-layout.test.tsx :: authenticated layout: the gate still works an ordinary page opens for a member
tests/routes/session-traffic.test.tsx :: 30-minute session traffic prints and bounds user_roles / profiles requests
tests/services/attachments.test.ts :: services/attachments download returns a signed URL
tests/services/attachments.test.ts :: services/attachments remove deletes row and storage object
tests/services/attachments.test.ts :: services/attachments upload cleans up storage on db insert failure
tests/services/attachments.test.ts :: services/attachments upload writes to storage then inserts row
tests/services/eod.test.ts :: services/eod upsert returns row
tests/services/eod.test.ts :: services/eod upsert throws on error
tests/services/exports.test.ts :: services/exports EXPORT_LABELS covers every kind
tests/services/exports.test.ts :: services/exports audit insert failure does not throw
tests/services/exports.test.ts :: services/exports runs blockers export
tests/services/exports.test.ts :: services/exports runs carry_forward export
tests/services/exports.test.ts :: services/exports runs daily_ops export
tests/services/exports.test.ts :: services/exports runs sla_violations export
tests/services/exports.test.ts :: services/exports runs task_audit export
tests/services/exports.test.ts :: services/exports runs user_activity export
tests/services/exports.test.ts :: services/exports runs workload export
tests/services/exports.test.ts :: services/exports xls format produces xls extension
tests/services/notif-prefs.test.ts :: services/notif-prefs save returns updated row
tests/services/notif-prefs.test.ts :: services/notif-prefs save throws on error
tests/services/operations.test.ts :: services/operations workSettings update throws on error
tests/services/predictions.test.ts :: services/predictions tomorrow filters score 0 and sorts desc
tests/services/predictions.test.ts :: services/predictions tomorrow throws on error
tests/services/tasks.test.ts :: services/tasks setStatus -> non-Completed resets done
tests/services/tasks.test.ts :: services/tasks setStatus leaving Blocked clears blocked_at
tests/services/tasks.test.ts :: services/tasks transfer updates assignee + sends notification
tests/services/workload.test.ts :: services/workload.snapshotToday throws on db error
tests/services/workload.test.ts :: services/workload.snapshotToday upserts rows
```

## Phase 1 – theme and base components (gate passed)
- `styles.css`: monochrome tokens; Tailwind's blue/slate/indigo families now render gray; green, amber and red kept, softened.
- Inter font is self-hosted in `public/fonts/` (no outside requests).
- Buttons, inputs, tabs, cards, dialogs, menus, tables and toasts restyled in `components/ui`.
- Accessibility themes unchanged, plus a sidebar color for both high-contrast modes.

## Phase 2 – layout (gate passed)
- Left sidebar (collapsible, remembered per browser) replaces the two top bars and right toolbar. Sections: top, Workspace, Work, Tracking, Reports.
- Same menu items and the same manager/member/admin rules as before; only grouping changed.
- Header: page title, search, Add Task, sync status, notifications, user menu. Bottom bar: Feedback, Accessibility (Notepad stays in the dock).
- Configure and Admin Controls moved into the "Operon" menu (admins only).
- Phone bottom bar and drawer restyled, structure unchanged. No new shortcuts.

## Phase 3 – task parts (gate passed)
- Status and priority badges are pill chips with small status circles and priority bars. All six statuses and three priorities unchanged.
- Task cards, task details, add/edit task form, board, comments, attachments, review and related dialogs restyled. Structure and behaviour unchanged.
- First gate run failed (2 color tests expect per-status color names); fixed by keeping those names, no test edited.

## Phase 4 – My Day, Tasks, Team Capacity (gate passed)
- Hex colors replaced with theme tokens; tabs are round pills; KPI cards are one thin-lined strip; Tasks height fits the new header.
- Seen, not changed: in narrow board columns, task titles are cut short because the card reserves room for its hover buttons (existing layout).

## Phase 5 – Executive, Calendar, Notebook, Team Leaves, EOD, My EOD, Blockers, Reviews (gate passed)
- Hex colors replaced with theme tokens. Chart series are grays, with green (done), amber (pending) and red (blocked).
- Calendar height adjusted to the new header.
- Not visually verified: Executive charts (no data in the fake setup), Notebook notes and Reviews list (need server calls the fake setup does not answer).

## Phase 6 – remaining screens (gate passed)
- Exports, Install, Inbox, Settings, Admin, Configure, Login, set-password, feedback and accessibility panels, hidden pages.
- Login artwork and logo are gray; the Excel download button is now the standard light button. The Noesis logo is unchanged.
- Downloaded Excel/CSV files and emails were not touched.

## Phase 7 – motion and final checks (gate passed)
- Buttons and links transition in 150 ms; each new page fades up once; reduced-motion setting turns this off.
- Header button rows now wrap on narrow screens (Team Leaves, Exports, Admin feedback panel).
- High-contrast light mode: darker status text and a visible logo.

### Checked
- Every page at 390, 820 and 1280 px wide: no page crashed; sideways scrolling found on 3 pages and fixed.
- Member account: menu shows Inbox, Reviews, Tasks, Notebook, My Day, Calendar, EOD, Blockers, Install; manager and admin pages redirect to My Day.
- Sidebar hide is remembered after reload; section collapse works; high-contrast and extra-large text modes render.
- TypeScript error count is the same as before (12).

### Please test with real data (the fake setup could not)
- Executive charts, Notebook notes, Reviews list, Forecast, Intelligence, the Settings > Notifications / Operations / Email pages.
- Creating, editing, timing and completing a task; approvals; EOD submit; exports download.
- The Android app and desktop app (they show this design only after deploy).

### Differences from the preview
- Pages keep their own structure (for example task cards and large page headings); colors, type, spacing details, layout frame and components follow the preview.
- Not added, as agreed: Search page, new keyboard shortcuts, "What's new" card.

Nothing was pushed or deployed.

## Layout pass: match the preview (26 December 2026)

Phases 0 to 7 changed colours and components but kept most page layouts. This pass changes the layouts.

- **Colours:** background and sidebar `#09090B`, surfaces `#111114`, modals and menus `#16161B`, borders `#27272A`, text `#F4F4F5` / `#A1A1AA`.
- **Task rows:** `TaskCard` has a new `variant="row"` (priority bars, task code, status circle, title, project, assignee, due date). It uses the same handlers, menus and dialogs as the card. Used on Tasks, My Day (list view), Blockers and the Calendar day dialog. The board keeps cards, with full-width titles.
- **Where row controls went:** logged-hours badges show on very wide screens only, and the description preview is in the task detail dialog. On phones the quick actions sit on a second line.
- **Team Capacity:** project cards are now full-width sections with one row per member. The avatar stack and the footer buttons are gone; "Assign Task" is in the section header and "View Full Details" is in its menu.
- **Page headers:** large titles are now small; Tasks and Team Capacity have no visible title, as in the preview.
- **Stat rows** are single hairline strips (`.stat-strip`); the Calendar panels are flat; numbers use the UI font.

Checks: 1079 tests pass and 36 fail (the same 36 as before the redesign), and the production build passes. Pages were checked with made-up data, so please try them with your real data.

Not changed: the Tasks filter panel and the Calendar side menu (the preview has neither, but both do real work), and task and date grouping.

## Screenshot pass (26 December 2026)

Pages reworked to match screenshots of the preview.

- **Colours:** app `#0A0A0B`, sidebar and cards `#111113`, borders `#222226`.
- **Tasks:** board view by default with a list toggle (remembered per browser); pills All / My Tasks / Team; the filter panel opens from a Filters button. Board and My Day cards show code, avatar, title, priority and due date.
- **Board columns:** In Progress, In Review, To Do, Blocked / On Hold, Completed. On Hold shares a column with Blocked, as before. The board shows the current page of results; bulk selection is in list view.
- **Team Capacity:** collapsible project sections of member cards. The section percentage is the average daily load (8h base) of the members shown.
- **Team Leaves:** strip of On Leave Today, Pending Requests, Approved This Month, Upcoming Holidays; flat table. Apply date and Request To are in the Member cell tooltip, reason under Type.
- **Calendar:** flat full-width grid with neutral chips. Calendar layers, Team Calendar, Leaves and Leave Report are behind the filter button; the mini month and Today list are removed. Weeks still start on Sunday.
- **Add Task:** composer layout (title, description, then fields). Same fields and behaviour.
- **Bottom bar:** Notepad, Feedback and Accessibility together on the right.
- **Exports & Reports:** pill tabs and quieter buttons.

No Active or All Projects pills on Tasks: the page has no such filters.

## Page-by-page pass

Layout and presentation only. No API calls, permissions, statuses or priorities changed.

- **Tasks:** List is the default view (a saved "board" choice is kept). Board cards show ID, assignee, title,
  priority bars and date. The hover actions sit on the card's top edge instead of over the ID. "Send for
  review" is an icon in that action bar (rows and cards). One avatar per task; "Assigned by" stays in its popover.
  Board columns stay in one row and scroll sideways when narrow; no nested column scrolling.
- **Team Capacity:** Table, Cards and Grid are all grouped by project, with a "No current tasks" section for
  members with no matching task. Table: Member, Current, Upcoming, Capacity, Overdue, Availability. Grid adds
  Done & History and Projects. The table is no longer paginated. Smaller member cards. One-row filter bar;
  Teams, Status, "Active work only" and the capacity rules moved under "More".
- **Executive:** header and filters wrap instead of clipping on narrow or zoomed screens.
- **My Day:** neutral tabs, a single Overdue heading.
- **Exports:** the on-screen "View" filters were removed (they never affected totals or downloads). Flat filter
  row, summary stat strip, member name shown once per group.

- **Board cards (follow-up):** hover actions sit inside the card beside the date, wider columns, lighter cards,
  full-height columns on Tasks. "Carry to tomorrow" is in the card menu instead of on the card.

## Sync pill and EOD pages (28 December 2026)

Presentation only. No API calls, permissions, calculations or saved data changed.

- **Sync pill (header):** neutral pill from theme tokens; only a small dot is coloured (green synced, grey
  pending or syncing, amber offline, red failed).
- **Per-task EOD (`/eod-tasks`, "My EOD" in the menu; there is no separate `/my-eod` route):** neutral
  Planned / Logged pills, the reporting guide is a tip that starts closed, flat task cards with inline details,
  neutral Done / In progress / Blocked pills, quick-fill chips beside the hours field.
- **EOD overview (`/eod`):** single KPI strip, plain search and view switch, flat member rows in the split board
  and table. Members see the same page without "Save Snapshot" and "Carry Forward All Tasks", as before.
- **New:** `StatusDot`, the shared coloured dot. An empty search result now says so instead of
  "All team members have submitted".

## One account menu (28 December 2026)

- The sidebar "Operon" menu is gone. The logo is now a plain link to the user's home page (My Day for members,
  Team Capacity for managers, the same page the old "Home" item opened).
- The top-right avatar opens the only account menu (`UserMenu`): Settings, Notification sound, Change password,
  Download desktop app, then Configure and Admin Controls for admins only, then Sign Out.
- "Notification sound" uses the same saved preference as the Audio Chime switch in Settings.
- No Theme item: the app has no theme switch.

## Interface themes (29 December 2026)

- **Settings > Appearance** (`/settings/appearance`, also in the account menu): System preference, Light, Pure Light,
  Dark, Magic Blue, Classic Dark, Custom. System preference has its own Light and Dark choice; Custom takes a
  background and an accent colour.
- Dark is still the default, so nothing changes for anyone who does not pick a theme. The choice is saved per user in
  `user_preferences.theme` (migration `20261229000000_user_preferences.sql`, run it before deploying). The browser keeps
  a copy (`operon_theme`) so the page opens in the right colours; `lib/theme-sync.ts` keeps the two in step.
- **How it works:** `lib/theme.ts` sets `data-theme` and `data-appearance` on `<html>`; the colours are in `styles.css`
  under "Interface themes". Tailwind's colour families now point at four shared ramps, and light themes flip them, so
  keep writing classes for dark (`text-slate-300`, `text-white`). Use tokens, not hex values, for new colours.
- Sign-in screens stay dark. The accessibility contrast theme still wins over any interface theme.
- Settings pages share one tab strip (`SettingsNav`), now shown to members too, with Appearance and Password added.

## Settings access by role (29 December 2026)

- Members get Appearance, Notifications and Password. Managers and admins also get Operations and Email Operations.
  Members who open those two addresses directly go to My Day (`MANAGER_ONLY_PREFIXES`).
- The three "send test email" server functions now refuse members (`requireManager` in `lib/access.server.ts`). They use
  the admin client, which skips row-level security, so any signed-in user could call them before.
- Work settings, team and task saves now check field names before building SQL (`assertColumnNames`).
- The `user_preferences` rule uses `req_uid()`, not `auth.uid()`: the browser saves through PostgREST 12, which does not fill
  the setting `auth.uid()` reads, so saves were refused with 403.

## New logo and loaders (30 December 2026)

- **Logo:** source SVGs are in `public/brand`. In the app use `OperonMark` or `OperonWordmark` (`components/brand/OperonLogo`);
  they take the text colour, so they work in every theme. The wordmark already reads "Operon": do not write the name beside it.
- **Icons:** `node scripts/generate-brand-icons.mjs` makes the web, desktop and Android icons from those SVGs.
- **Full-screen loader:** one `SplashScreen` in the root document, part of the first HTML. Screens that are not ready render
  `FullScreenLoader`, which keeps it up (`lib/splash.ts`). The logo animation plays in full once per browser tab (1.5 s at most);
  after that the loader leaves as soon as the app is ready. After 10 seconds it says so and offers a reload.
- **Smaller loaders:** `OperonLoader` for panels and pages, `OperonSpinner` for buttons. Do not add `Loader2` spinners.
- With "reduce motion" on, the logo is still and there is no moving background.

## Team Capacity: what everyone does today (31 December 2026)

- Team Capacity opens on **Projects**. **Members** (same Table, Cards and Grid buttons, opens in Cards) shows, in Table view, one row per person with the task in progress and its project, the other tasks of today,
  today's load, and what is blocked or late. **Projects** shows the earlier Table, Cards and Grid. No new page.
- **Logged hours** (third tab) is a calendar of hours per person per day, by week or month; click a day for its tasks. It uses
  the timer and the hours typed in by hand (`loggedByDay` in `lib/workload-rules.ts`; today's load uses the same hours).
- **Today's load** is hours logged today plus the work left for today, divided by the hours the person can work today. Before,
  it added the planned hours of every open task, whatever the day. The rules are in `lib/workload-rules.ts`; use it for any
  other screen that shows today's load.
- A half-day leave halves the hours (it used to count as a full day off). Office holidays and non-working days show "Day off".
  A blocked task no longer makes a person "Overloaded"; it is shown beside the load.
- Managers and admins change the limits in Settings > Operations > "Today's load rules" (migration
  `20261231000000_workload_rules.sql`; until it runs the app uses 80%, 100%, 1h and off, and saving that card fails).
- The Executive "Capacity" column is now called "Hours: logged / planned", which is what it always showed.

## Reports & Export: Member Capacity Breakdown (31 December 2026)

- The report card has its heading and team totals back (Working Days, Per Member, Members, Team Gross Capacity, Till Today:
  Expected, Logged, Remaining), in place of the strip of boxes. The member CSV and Excel files list the same totals above the
  table. All of them come from `lib/capacity-summary.ts`.

## Calendar: logged hours and month summary (1 January 2027)

- A month cell shows one value, the hours logged, as plain text, with any extra in a soft amber badge ("8.6h +0.6h"), and a 2px bar:
  green logged, grey still to do, amber extra. Bars, dots and grid lines are faded on purpose, so the numbers and tasks stand out. What is left is in the tooltip. Week, Day and List write it out; the day panel lists the tasks.
- A month cell lists at most two tasks. Leave and WFH are one chip ("3 on leave · 1 WFH"); click it for the names.
- They are your own hours. When a manager picks an assignee, they are that person's.
- The target is the daily hours from Settings; half on a half-day leave, none on leave, office holidays and non-working days.
  Days to come never show "left".
- The bottom bar totals the month: working days, expected, logged, remaining, extra (only when logged is over expected), and a status. The status compares the hours logged
  with the days before today, so the current day cannot put anyone behind.
- Rules in `lib/month-hours.ts`, on top of `loggedByDay`, so the numbers match Team Capacity > Logged hours.
