#!/usr/bin/env node
/**
 * Copy sign-in details from the `keycloak` schema into auth.credentials.
 *
 *   DATABASE_URL=... node scripts/auth/import-keycloak-users.mjs            # dry run, changes nothing
 *   DATABASE_URL=... node scripts/auth/import-keycloak-users.mjs --execute
 *
 * Only people who have an Operon profile with the SAME id are copied. Keycloak accounts without a
 * profile (demo, dummy and deleted users) and the Keycloak master admin are never copied.
 * Password hashes are portable, so everyone keeps their password. Hashes are never printed.
 * Safe to re-run: a password already changed in Operon is never overwritten.
 */
import pg from "pg";

const execute = process.argv.includes("--execute");
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set");
  process.exit(2);
}
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();

try {
  await db.query("BEGIN");
  const { rows } = await db.query(`
    SELECT p.id, p.email AS profile_email, p.is_active,
           k.email AS kc_email, k.enabled, k.email_verified,
           c.secret_data, c.credential_data, c.created_date
      FROM public.profiles p
      LEFT JOIN keycloak.realm r ON r.name = 'lovable'
      LEFT JOIN keycloak.user_entity k ON k.id = p.id::text AND k.realm_id = r.id
      LEFT JOIN LATERAL (
        SELECT * FROM keycloak.credential c
         WHERE c.user_id = k.id AND c.type = 'password'
         ORDER BY c.priority LIMIT 1) c ON true
     ORDER BY p.email`);

  const problems = [];
  let added = 0,
    refreshed = 0,
    kept = 0;
  for (const u of rows) {
    const skip = (why) => problems.push(`${u.profile_email}: ${why}`);
    if (!u.kc_email) {
      skip("no Keycloak account");
      continue;
    }
    if (!u.enabled) {
      skip("disabled in Keycloak");
      continue;
    }
    if (!u.secret_data) {
      skip("no password in Keycloak");
      continue;
    }
    const email = u.kc_email.trim().toLowerCase();
    if (email !== u.profile_email.trim().toLowerCase()) {
      skip("email differs between Keycloak and profile");
      continue;
    }
    const secret = JSON.parse(u.secret_data);
    const meta = JSON.parse(u.credential_data);
    if (meta.algorithm !== "pbkdf2-sha512" || Buffer.from(secret.value, "base64").length !== 64) {
      skip(`unsupported password hash (${meta.algorithm})`);
      continue;
    }
    const hash = `pbkdf2-sha512$${meta.hashIterations}$${secret.salt}$${secret.value}`;
    const changedAt = new Date(Number(u.created_date));
    // Overwrite only when Keycloak's password is newer than ours (changed there before the cutover).
    const res = await db.query(
      `INSERT INTO auth.credentials AS a (user_id, email, password_hash, email_verified_at, password_changed_at)
       VALUES ($1, $2, $3, CASE WHEN $4 THEN now() END, $5)
       ON CONFLICT (user_id) DO UPDATE
         SET password_hash = EXCLUDED.password_hash, password_changed_at = EXCLUDED.password_changed_at,
             updated_at = now()
       WHERE a.password_changed_at IS NULL OR a.password_changed_at < EXCLUDED.password_changed_at
       RETURNING (xmax = 0) AS inserted`,
      [u.id, email, hash, u.email_verified, changedAt],
    );
    if (!res.rows[0]) kept++;
    else if (res.rows[0].inserted) added++;
    else refreshed++;
    console.log(`  ${email}${u.is_active ? "" : " (deactivated)"}`);
  }
  const {
    rows: [{ n }],
  } = await db.query(`
    SELECT count(*)::int AS n FROM keycloak.user_entity k JOIN keycloak.realm r ON r.id = k.realm_id
     WHERE r.name = 'lovable' AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id::text = k.id)`);

  console.log(
    `\nprofiles: ${rows.length}  added: ${added}  updated: ${refreshed}  already current: ${kept}`,
  );
  console.log(`Keycloak accounts without a profile, left out: ${n}`);
  if (problems.length) console.log(`NOT imported:\n  ${problems.join("\n  ")}`);
  await db.query(execute ? "COMMIT" : "ROLLBACK");
  console.log(execute ? "Done." : "Dry run: nothing was changed. Add --execute to apply.");
  if (problems.length) process.exitCode = 1;
} catch (err) {
  await db.query("ROLLBACK").catch(() => {});
  throw err;
} finally {
  await db.end();
}
