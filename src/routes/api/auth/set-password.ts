import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const Body = z.object({
  token: z.string().min(20).max(200),
  password: z.string().min(1).max(1024),
});

/** Choose a password from a reset or invite link. */
export const Route = createFileRoute("/api/auth/set-password")({
  server: {
    handlers: {
      POST: async (ctx) => {
        const http = await import("@/lib/auth/http.server");
        const { setPasswordWithToken } = await import("@/lib/auth/auth-service.server");
        return http.authRoute(async (request) => {
          const { token, password } = await http.readJson(request, Body);
          const { email } = await setPasswordWithToken(token, password);
          return http.json({ ok: true, email }, { cookie: http.clearedCookie(request) });
        })(ctx);
      },
    },
  },
});
