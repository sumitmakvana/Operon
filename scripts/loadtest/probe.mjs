#!/usr/bin/env node
/**
 * Deterministic per-route probe: one manager and one member visit every route once
 * (cold page, then idle for IDLE_S) and the bytes/requests per REST resource are recorded
 * with the full query string, so two builds can be compared route by route.
 *   LT_PASSWORD=... OUT=scripts/loadtest/out/probe_x.json node scripts/loadtest/probe.mjs
 */
import { chromium } from "playwright-core";
import fs from "node:fs";
import { signIn, sessionCookie } from "./auth.mjs";

const APP = process.env.APP_URL || "http://localhost:7050";
const IDLE = Number(process.env.IDLE_S || 8) * 1000;
const OUT = process.env.OUT || "scripts/loadtest/out/probe.json";
const users = JSON.parse(fs.readFileSync("scripts/loadtest/users.local.json", "utf8"));
const ROUTES = {
  manager: ["/command", "/dashboard", "/planning", "/eod-tasks", "/team-capacity", "/workload", "/reviews", "/tasks", "/executive", "/time-tracking", "/notifications", "/manager", "/calendar"],
  member: ["/my-day", "/today", "/tasks", "/calendar", "/notifications", "/eod", "/leaves", "/notebook"],
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({ channel: "msedge", headless: true });
const result = {};
for (const role of ["manager", "member"]) {
  const u = users.find((x) => x.role === role);
  const tok = await signIn(u.email, process.env.LT_PASSWORD);
  for (const route of ROUTES[role]) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.addCookies([sessionCookie(tok.session)]);
    const page = await ctx.newPage();
    const rec = [];
    page.on("requestfinished", async (rq) => {
      const x = new URL(rq.url());
      if (x.pathname.startsWith("/assets") || x.pathname.endsWith(".svg")) return;
      let s = null; try { s = await rq.sizes(); } catch {}
      rec.push({ m: rq.method(), k: x.port === "7051" ? "api" : x.pathname.startsWith("/api/auth") ? "auth" : x.pathname.startsWith("/socket.io") ? "sio" : "app", p: x.pathname, q: x.search.slice(0, 300), down: (s?.responseHeadersSize ?? 0) + (s?.responseBodySize ?? 0), up: (s?.requestHeadersSize ?? 0) + (s?.requestBodySize ?? 0) });
    });
    await page.goto(APP + route, { waitUntil: "load", timeout: 30000 }).catch(() => {});
    await sleep(IDLE);
    result[`${role}:${route}`] = rec;
    await ctx.close();
  }
}
await browser.close();
fs.writeFileSync(OUT, JSON.stringify(result));
console.log("probe done", Object.keys(result).length);
