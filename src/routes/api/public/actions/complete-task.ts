import { createFileRoute } from "@tanstack/react-router";
import { emailActionHandlers } from "@/lib/email-actions.server";

/** "Mark Completed" email button. GET only shows a confirmation page; POST needs the signed token. */
export const Route = createFileRoute("/api/public/actions/complete-task")({
  server: { handlers: emailActionHandlers("email-complete") },
});
