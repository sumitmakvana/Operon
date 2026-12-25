# Operon "Configure" screen: status, release steps and next work

Checked on 25 December 2026 against a **local copy** of the database. The live system was not accessed.

## 1. Summary

The Configure screen (admin only, `/configure`) is where work types, statuses, workflows, fields, roles and approvals are set up. Several parts did not work. They are fixed and tested locally, **not yet released**.

Two features save settings that the rest of the app does not use yet (section 5). The screen now says so.

## 2. What was broken and is now fixed

| # | Problem | Effect on users |
|---|---|---|
| 1 | "New Work Type" changed the address but showed the same page | The setup wizard could not be opened |
| 2 | Database did not recognise the signed-in user on direct saves | Saving statuses, fields, workflow and approvals was refused |
| 3 | Edit dialogs opened blank; "New" dialogs kept the previous entry | Wrong or lost settings; a second approval step failed |
| 4 | Importing an exported file failed | Import unusable |
| 5 | 4 of 5 industry templates failed to install | Only "IT Engineering" worked |
| 6 | Restoring a snapshot did not restore workflows or approvals | Restore was incomplete |
| 7 | Import ignored approval chains and role hierarchy | Silent data loss when moving settings |
| 8 | Preview showed "role: null"; an approver field choice was never saved | Misleading screens |

Problem 2 was confirmed on the local copy only. Step 3.2 checks whether the live system has it.

### Screen improvements

- Grouped side menu (a dropdown on phones) in place of ten tabs.
- The open section and work type stay after a page reload and can be shared as a link.
- Health lists blocked types first, filters by state, and "Fix" opens the right type.
- Confirmation before delete or template install.
- Loading and empty states, readable error messages, labelled icon buttons.

## 3. Release steps

Do these in order, from the `infra` folder on the server.

**3.1 Back up the database.**

```sh
docker compose exec -T postgres sh -c 'pg_dump -U $POSTGRES_USER -Fc $POSTGRES_DB' > before-configure.dump
```

**3.2 Check the sign-in function (read only).** Save the output for rollback.

```sh
docker compose exec -T postgres sh -c 'psql -U $POSTGRES_USER -d $POSTGRES_DB -At -c "select pg_get_functiondef(\$\$auth.uid\$\$::regproc); select pg_get_functiondef(\$\$auth.role\$\$::regproc); select pg_get_functiondef(\$\$public.restore_config\$\$::regproc); select pg_get_functiondef(\$\$public.install_template\$\$::regproc);"' > functions-before.sql
```

If `auth.uid` mentions `request.jwt.claims`, live already handles problem 2. In that case compare its definition with the new one before applying the second migration.

**3.3 Apply the two database changes.**

```sh
for f in 20261225000000_configure_templates_and_restore_fix 20261225010000_auth_uid_reads_jwt_claims; do
  docker compose exec -T postgres sh -c 'psql -U $POSTGRES_USER -d $POSTGRES_DB -v ON_ERROR_STOP=1 -1' < ../supabase/migrations/$f.sql
done
```

The second one changes how every direct database request identifies the user, not only on this screen.

**3.4 Release the app** with your usual build and deploy.

**3.5 Check after release**, signed in as an admin:

1. Configure > New Work Type opens the wizard.
2. Add a field to a test type and save.
3. Versions > take a snapshot.
4. Import / Export > export, then import the same file.
5. A normal user can still create and update a task.

**Rollback:** redeploy the previous app version. To undo the database changes, run the saved `functions-before.sql` (add a `;` after each function). Use the full backup only if data is damaged, because it discards everything entered since.

## 4. Test results (local)

- 48 of 48 browser checks passed: every section, create and edit, snapshot and restore, export and import, template install and reinstall, the wizard, and phone width.
- Unit tests: 1079 pass, 36 fail, 47 skipped. The counts are the same before and after this work.
- Type check: 12 errors elsewhere in the app, none in the changed files.
- **Not tested:** role members and hierarchy on screen, archiving a field, disabling a type, deleting a status, snapshot download and delete, non-admin access (unchanged), and the desktop and Android apps.

## 5. Next work (needs a decision)

| Priority | Item | Why it matters | Decision needed |
|---|---|---|---|
| 1 | Set up the work types with no statuses (10 active and inactive show as blocked or not ready) | They have no workflow | Which types are still needed? Disable the rest |
| 2 | Make task screens use each type's statuses and workflow | Today tasks offer six fixed statuses; custom statuses and transitions have no effect | Do you want custom workflows? This changes how task status is stored, so it is a larger project |
| 3 | Start approvals when a task is completed, and add approve / reject | Approval chains never trigger today | Do you need this, or are task reviewers enough? If not needed, hide the section |
| 4 | Fix the 36 failing tests and 12 type errors, then block releases on them | Real faults can hide among known failures | None |
| 5 | Remove scheduled database jobs that call a missing function | The local copy logs an error every minute | Check whether live has them |
