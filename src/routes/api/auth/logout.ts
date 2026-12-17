import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/auth/logout")({
  server: {
    handlers: {
      POST: async (ctx) => {
        const http = await import("@/lib/auth/http.server");
        const { logout } = await import("@/lib/auth/auth-service.server");
        return http.authRoute(async (request) => {
          await logout(http.readSessionCookie(request));
          return http.json({ ok: true }, { cookie: http.clearedCookie(request) });
        })(ctx);
      },
    },
  },
});
