import { createFileRoute } from "@tanstack/react-router";
import { emailActionHandlers } from "@/lib/email-actions.server";

/** "Carry Forward" email button. GET only shows a confirmation page; POST needs the signed token. */
export const Route = createFileRoute("/api/public/actions/carry-forward-task")({
  server: { handlers: emailActionHandlers("email-carry") },
});
