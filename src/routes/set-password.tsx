import { OperonSpinner } from "@/components/brand/OperonLoader";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { auth } from "@/integrations/backend/auth";
import {
  AuthFormError,
  AuthScreen,
  authLink,
  PasswordInput,
  primaryPill,
} from "@/components/auth/AuthScreen";

/** Opened from the link in a password-reset or invite email: /set-password#token=… */
export const Route = createFileRoute("/set-password")({
  component: SetPasswordPage,
});

function SetPasswordPage() {
  // undefined = not read yet (the server never sees the fragment), null = no token in the link
  const [token, setToken] = useState<string | null>();
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const readLink = (isNewLink: boolean) => {
      const value = new URLSearchParams(window.location.hash.slice(1)).get("token");
      // React runs effects twice in development; the second run must not drop the token.
      setToken((known) => (isNewLink && value ? value : (known ?? value)));
      if (isNewLink && value) {
        // Another link was opened in this tab: start over with it.
        setDone(false);
        setError(null);
        setPassword("");
        setRepeat("");
      }
      // Don't leave a working link in the address bar or the history.
      if (value) window.history.replaceState(null, "", window.location.pathname);
    };
    readLink(false);
    const onHashChange = () => readLink(true);
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    if (password !== repeat) {
      setError("The two passwords don’t match.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await auth.setPassword(token, password);
      setDone(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  // Full page loads, so nothing from a previous session stays in memory.
  if (done) {
    return (
      <AuthScreen title="Password saved">
        <div className="w-full flex flex-col gap-4 text-center">
          <p className="text-[15px] text-muted-foreground">
            You can now log in with your new password. Other devices were signed out.
          </p>
          <a href="/login" className={primaryPill}>
            Log in
          </a>
        </div>
      </AuthScreen>
    );
  }

  if (token === null) {
    return (
      <AuthScreen title="This link doesn’t work">
        <div className="w-full flex flex-col gap-4 text-center">
          <p className="text-[15px] text-muted-foreground">
            Open the link from your email again, or request a new one from the login page.
          </p>
          <a href="/login" className={primaryPill}>
            Go to login
          </a>
        </div>
      </AuthScreen>
    );
  }

  return (
    <AuthScreen title="Choose your password">
      <form onSubmit={submit} className="w-full flex flex-col gap-4">
        <PasswordInput
          required
          autoFocus
          minLength={10}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="new-password"
          placeholder="New password…"
          aria-label="New password"
          aria-describedby="password-hint"
        />
        <PasswordInput
          required
          value={repeat}
          onChange={(e) => setRepeat(e.target.value)}
          autoComplete="new-password"
          placeholder="Repeat new password…"
          aria-label="Repeat new password"
        />
        <p id="password-hint" className="text-center text-sm text-muted-foreground">
          Use at least 10 characters.
        </p>
        <AuthFormError message={error} />
        <button type="submit" disabled={loading || !token} className={primaryPill}>
          {loading ? (
            <OperonSpinner className="h-4 w-4" aria-label="Please wait" />
          ) : (
            "Save password"
          )}
        </button>
        <a href="/login" className={authLink + " mt-2"}>
          Back to login
        </a>
      </form>
    </AuthScreen>
  );
}
