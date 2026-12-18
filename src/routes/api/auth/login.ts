import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const Body = z.object({ email: z.string().min(1).max(320), password: z.string().min(1).max(1024) });

export const Route = createFileRoute("/api/auth/login")({
  server: {
    handlers: {
      POST: async (ctx) => {
        const http = await import("@/lib/auth/http.server");
        const { login } = await import("@/lib/auth/auth-service.server");
        return http.authRoute(async (request) => {
          const result = await login(await http.readJson(request, Body), http.clientInfo(request));
          return http.json(http.grantBody(result), {
            cookie: http.sessionCookie(request, result.sessionToken),
          });
        })(ctx);
      },
    },
  },
});
