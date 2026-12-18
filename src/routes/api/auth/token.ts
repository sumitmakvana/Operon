import { createFileRoute } from "@tanstack/react-router";

/** Exchange the session cookie for a short-lived access token. */
export const Route = createFileRoute("/api/auth/token")({
  server: {
    handlers: {
      POST: async (ctx) => {
        const http = await import("@/lib/auth/http.server");
        const { issueAccessToken } = await import("@/lib/auth/auth-service.server");
        return http.authRoute(async (request) =>
          http.json(http.grantBody(await issueAccessToken(http.readSessionCookie(request)))),
        )(ctx);
      },
    },
  },
});
