import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const Body = z.object({ email: z.string().min(1).max(320) });

export const Route = createFileRoute("/api/auth/forgot-password")({
  server: {
    handlers: {
      POST: async (ctx) => {
        const http = await import("@/lib/auth/http.server");
        const { createPasswordReset } = await import("@/lib/auth/auth-service.server");
        const { sendPasswordResetEmail } = await import("@/lib/auth/auth-mail.server");
        return http.authRoute(async (request) => {
          const { email } = await http.readJson(request, Body);
          // Not awaited: neither the answer nor its timing may reveal whether the account exists.
          void createPasswordReset(email)
            .then((reset) => (reset ? sendPasswordResetEmail(reset) : undefined))
            .catch((err) => console.error("[auth] password reset failed:", err));
          return http.json({ ok: true });
        })(ctx);
      },
    },
  },
});
