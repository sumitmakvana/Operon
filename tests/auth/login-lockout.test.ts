// @vitest-environment node
import { generateKeyPairSync } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const query = vi.fn();
vi.mock("@/integrations/postgres/client.server", () => ({ getPool: () => ({ query }) }));

import { login } from "@/lib/auth/auth-service.server";
import { hashPassword } from "@/lib/auth/password.server";

const client = { ip: null, userAgent: null };
const input = { email: "ann@x.test", password: "the right password" };
let failures = 0;
let active = true;

beforeEach(async () => {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const pem = privateKey.export({ type: "pkcs8", format: "pem" });
  process.env.AUTH_JWT_PRIVATE_KEY = Buffer.from(pem).toString("base64");
  const hash = await hashPassword(input.password);
  active = true;
  query.mockReset();
  query.mockImplementation(async (sql: string) => {
    if (sql.includes("FROM auth.credentials")) {
      return { rows: [{ id: "u1", hash, name: "Ann", is_active: active }] };
    }
    if (sql.includes("AS by_email")) return { rows: [{ by_email: failures, by_ip: 0 }] };
    return { rows: [{ id: "1" }] };
  });
});

const ran = (part: string) => query.mock.calls.some(([sql]) => String(sql).includes(part));

describe("login lockout", { timeout: 30_000 }, () => {
  it("refuses even the right password once the limit is passed, and opens no session", async () => {
    failures = 11; // includes the current attempt
    await expect(login(input, client)).rejects.toMatchObject({ status: 429 });
    expect(ran("outcome = 'blocked'")).toBe(true);
    expect(ran("INSERT INTO auth.sessions")).toBe(false);
  });

  it("still lets the right password in on the last allowed attempt", async () => {
    failures = 10;
    await expect(login(input, client)).resolves.toMatchObject({ user: { id: "u1" } });
    expect(ran("outcome = 'ok'")).toBe(true);
  });

  it("refuses a deactivated account without opening a session", async () => {
    failures = 1;
    active = false;
    await expect(login(input, client)).rejects.toMatchObject({ status: 403, code: "deactivated" });
    expect(ran("INSERT INTO auth.sessions")).toBe(false);
  });
});
