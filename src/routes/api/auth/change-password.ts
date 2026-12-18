import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const Body = z.object({
  currentPassword: z.string().min(1).max(1024),
  newPassword: z.string().min(1).max(1024),
});

export const Route = createFileRoute("/api/auth/change-password")({
  server: {
    handlers: {
      POST: async (ctx) => {
        const http = await import("@/lib/auth/http.server");
        const { changePassword } = await import("@/lib/auth/auth-service.server");
        return http.authRoute(async (request) => {
          const body = await http.readJson(request, Body);
          await changePassword(http.readSessionCookie(request), body, http.clientInfo(request));
          return http.json({ ok: true });
        })(ctx);
      },
    },
  },
});
