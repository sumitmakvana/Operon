#!/usr/bin/env node
/**
 * Creates the load-test accounts on the LOCAL stack: a login (same password hash format the app
 * uses), the profile (made by the database trigger) and the role, via docker exec into the local DB.
 *
 *   LT_PASSWORD=... node scripts/loadtest/provision-users.mjs
 */
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";

const PASSWORD = process.env.LT_PASSWORD;
if (!PASSWORD) throw new Error("set LT_PASSWORD");
const OUT = process.argv[2] || "scripts/loadtest/users.local.json";

const users = [
  ...Array.from({ length: 5 }, (_, i) => ({ n: `ltmgr${i + 1}`, role: "manager" })),
  ...Array.from({ length: 5 }, (_, i) => ({ n: `ltmem${i + 1}`, role: "member" })),
].map((u) => ({ ...u, email: `${u.n}@loadtest.local`, id: crypto.randomUUID() }));

// pbkdf2-sha512$iterations$salt$hash, as src/lib/auth/password.server.ts writes it.
function hash(password) {
  const salt = crypto.randomBytes(16);
  const h = crypto.pbkdf2Sync(password, salt, 210_000, 64, "sha512");
  return `pbkdf2-sha512$210000$${salt.toString("base64")}$${h.toString("base64")}`;
}

const sql = ["BEGIN;"];
for (const u of users) {
  // Re-running replaces the account (same email, new id).
  sql.push(
    `DELETE FROM auth.users WHERE email = '${u.email}';`,
    `INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES ('${u.id}', '${u.email}', '{"display_name":"${u.n}"}');`,
    `INSERT INTO auth.credentials (user_id, email, password_hash, email_verified_at) VALUES ('${u.id}', '${u.email}', '${hash(PASSWORD)}', now());`,
    `UPDATE public.user_roles SET role = '${u.role}' WHERE user_id = '${u.id}';`,
  );
}
sql.push("COMMIT;");

execFileSync(
  "docker",
  ["exec", "-i", "operon-local-db-postgres", "psql", "-U", process.env.DB_USER || "postgres", "-d", process.env.DB_NAME || "dailyflow_test", "-v", "ON_ERROR_STOP=1"],
  { input: sql.join("\n"), stdio: ["pipe", "inherit", "inherit"] },
);
fs.writeFileSync(OUT, JSON.stringify(users.map(({ n, role, email, id }) => ({ n, role, email, id })), null, 2));
console.log("wrote", OUT);
