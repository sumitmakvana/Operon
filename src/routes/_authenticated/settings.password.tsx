import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { auth } from "@/integrations/backend/auth";
import { useAuth } from "@/hooks/use-auth";
import { SettingsNav } from "@/components/SettingsNav";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/_authenticated/settings/password")({
  component: ChangePasswordPage,
});

const EMPTY = { current: "", next: "", repeat: "" };

function ChangePasswordPage() {
  const { user } = useAuth();
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.next !== form.repeat) {
      setError("The two new passwords don’t match.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await auth.changePassword(form.current, form.next);
      setForm(EMPTY);
      toast.success("Password changed. Your other devices were signed out.");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const field = (key: keyof typeof EMPTY, label: string, autoComplete: string, hint?: string) => (
    <div className="space-y-1.5">
      <Label htmlFor={`password-${key}`} className="text-xs font-medium">
        {label}
      </Label>
      <Input
        id={`password-${key}`}
        type="password"
        required
        minLength={key === "next" ? 10 : undefined}
        autoComplete={autoComplete}
        value={form[key]}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
        aria-describedby={hint ? `password-${key}-hint` : undefined}
      />
      {hint && (
        <p id={`password-${key}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  );

  return (
    <div className="max-w-xl mx-auto px-3 md:px-4 py-4 space-y-4">
      <h1 className="text-[15px] font-medium">Change password</h1>
      <SettingsNav />
      <Card className="p-4">
        <form onSubmit={submit} className="space-y-4">
          {/* Lets password managers update the right entry. */}
          <input type="hidden" name="username" autoComplete="username" value={user?.email ?? ""} />
          {field("current", "Current password", "current-password")}
          {field("next", "New password", "new-password", "Use at least 10 characters.")}
          {field("repeat", "Repeat new password", "new-password")}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" size="sm" disabled={busy}>
            {busy ? "Saving…" : "Change password"}
          </Button>
        </form>
      </Card>
    </div>
  );
}
