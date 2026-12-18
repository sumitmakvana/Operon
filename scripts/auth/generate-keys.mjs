#!/usr/bin/env node
/**
 * Generate the signing keys for in-app auth and write them into an env file. Values are never printed.
 *
 *   node scripts/auth/generate-keys.mjs <env-file> [--force]
 *
 * Writes:
 *   AUTH_JWT_PRIVATE_KEY       RSA private key (base64 of the PEM). App container only.
 *   PGRST_JWT_SECRET           JWKS PostgREST trusts: our public key + a NEW service-role key.
 *   SUPABASE_SERVICE_ROLE_KEY  service_role token signed with that new key (replaces the leaked one).
 *
 * With --force every value is replaced: restart PostgREST and the app together.
 */
import {
  createHmac,
  createPublicKey,
  createHash,
  generateKeyPairSync,
  randomBytes,
} from "node:crypto";
import fs from "node:fs";

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("--"));
const force = args.includes("--force");
if (!file || !fs.existsSync(file)) {
  console.error("usage: generate-keys.mjs <existing env-file> [--force]");
  process.exit(2);
}

let text = fs.readFileSync(file, "utf8");
if (/^(AUTH_JWT_PRIVATE_KEY|PGRST_JWT_SECRET)=.+/m.test(text) && !force) {
  console.error(`${file} already has auth keys. Use --force to replace them.`);
  process.exit(1);
}

const b64 = (v) => Buffer.from(v).toString("base64url");
const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const pem = privateKey.export({ type: "pkcs8", format: "pem" });
const pub = createPublicKey(privateKey).export({ format: "jwk" });
// RFC 7638 thumbprint; src/lib/auth/tokens.server.ts derives the same kid.
const kid = createHash("sha256")
  .update(JSON.stringify({ e: pub.e, kty: pub.kty, n: pub.n }))
  .digest("base64url");

const serviceSecret = randomBytes(48);
const serviceKid = `service-${randomBytes(4).toString("hex")}`;
const head = b64(JSON.stringify({ alg: "HS256", typ: "JWT", kid: serviceKid }));
const body = b64(
  JSON.stringify({ iss: "operon", role: "service_role", iat: Math.floor(Date.now() / 1000) }),
);
const sig = createHmac("sha256", serviceSecret).update(`${head}.${body}`).digest("base64url");

const keys = [
  { kty: "RSA", kid, alg: "RS256", use: "sig", n: pub.n, e: pub.e },
  { kty: "oct", kid: serviceKid, alg: "HS256", k: serviceSecret.toString("base64url") },
];

const values = {
  AUTH_JWT_PRIVATE_KEY: Buffer.from(pem).toString("base64"),
  PGRST_JWT_SECRET: `'${JSON.stringify({ keys })}'`,
  SUPABASE_SERVICE_ROLE_KEY: `${head}.${body}.${sig}`,
};
for (const [k, v] of Object.entries(values)) {
  const re = new RegExp(`^${k}=.*$`, "m");
  text = re.test(text)
    ? text.replace(re, () => `${k}=${v}`)
    : `${text.replace(/\n?$/, "\n")}${k}=${v}\n`;
}
fs.writeFileSync(file, text);
console.log(`Updated ${file}: ${Object.keys(values).join(", ")}`);
console.log(`PostgREST will trust ${keys.length} keys.`);
