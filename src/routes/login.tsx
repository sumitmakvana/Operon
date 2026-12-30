import { OperonSpinner } from "@/components/brand/OperonLoader";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { ArrowLeft } from "lucide-react";
import { auth } from "@/integrations/backend/auth";
import { getMyRoles } from "@/services/auth.functions";
import {
  AuthFormError,
  AuthScreen,
  authField,
  authLink,
  PasswordInput,
  primaryPill,
} from "@/components/auth/AuthScreen";

const loginSearchSchema = z.object({
  redirect: z.string().optional(),
});

export const Route = createFileRoute("/login")({
  validateSearch: loginSearchSchema,
  component: LoginPage,
});

async function resolveLanding(fallback?: string): Promise<string> {
  // Only a path on this site. Browsers treat "\" like "/", so "/\evil.com" would leave it too.
  if (fallback && /^\/(?![/\\])/.test(fallback) && !/^\/login(?![\w-])/.test(fallback)) {
    return fallback;
  }
  try {
    const roles = (await getMyRoles()) as string[];
    const isManager = roles.includes("manager") || roles.includes("admin");
    return isManager ? "/team-capacity" : "/my-day";
  } catch {
    return "/my-day";
  }
}

function LoginPage() {
  const { redirect } = Route.useSearch();
  const [view, setView] = useState<"login" | "forgot" | "sent">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Already signed in: skip the form.
  useEffect(() => {
    let active = true;
    auth.getSession().then(async ({ data }) => {
      if (!active || !data.session) return;
      const to = await resolveLanding(redirect);
      if (active) window.location.replace(to);
    });
    return () => {
      active = false;
    };
  }, [redirect]);

  const show = (next: typeof view) => {
    setError(null);
    setPassword("");
    setView(next);
  };

  const logIn = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    // Read the fields themselves: browsers can autofill them without telling React.
    const form = new FormData(e.currentTarget);
    const mail = String(form.get("email") ?? "").trim();
    const pass = String(form.get("password") ?? "");
    if (!mail || !pass) {
      setError(mail ? "Enter your password." : "Enter your email address.");
      return;
    }
    setLoading(true);
    setError(null);
    const { error } = await auth.signInWithPassword({ email: mail, password: pass });
    if (error) {
      setError(error.message);
      setLoading(false);
      return;
    }
    // Keep the button busy until the new page replaces this one.
    window.location.replace(await resolveLanding(redirect));
  };

  const requestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) {
      setError("Enter your email address.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await auth.requestPasswordReset(email);
      show("sent");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const emailInput = (
    <input
      id="email"
      name="email"
      type="email"
      autoFocus
      value={email}
      onChange={(e) => setEmail(e.target.value)}
      autoComplete="username"
      placeholder="Enter your email address…"
      aria-label="Email address"
      className={authField}
    />
  );
  const spin = <OperonSpinner className="h-4 w-4" aria-label="Please wait" />;
  const backToLogin = (
    <button type="button" onClick={() => show("login")} className={authLink + " mt-2"}>
      <ArrowLeft className="h-4 w-4" />
      Back to login
    </button>
  );

  if (view === "sent") {
    return (
      <AuthScreen title="Check your email">
        <div className="w-full flex flex-col gap-4 text-center">
          <p className="text-[15px] leading-relaxed text-muted-foreground">
            If <span className="text-foreground break-all">{email.trim()}</span> has an Operon
            account, we sent a link to reset the password. It expires in 1 hour.
          </p>
          <p className="text-sm text-muted-foreground">
            Nothing there? Check your spam folder, or ask your administrator.
          </p>
          {backToLogin}
        </div>
      </AuthScreen>
    );
  }

  if (view === "forgot") {
    return (
      <AuthScreen title="Reset your password">
        <form onSubmit={requestReset} noValidate className="w-full flex flex-col gap-4">
          <p className="text-center text-[15px] text-muted-foreground">
            Enter your email and we’ll send you a link to choose a new password.
          </p>
          {emailInput}
          <AuthFormError message={error} />
          <button type="submit" disabled={loading} className={primaryPill}>
            {loading ? spin : "Send reset link"}
          </button>
          {backToLogin}
        </form>
      </AuthScreen>
    );
  }

  return (
    <AuthScreen title="Log in">
      <form onSubmit={logIn} noValidate className="w-full flex flex-col gap-4">
        {emailInput}
        <PasswordInput
          id="password"
          name="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          placeholder="Enter your password…"
          aria-label="Password"
        />
        <AuthFormError message={error} />
        <button type="submit" disabled={loading} className={primaryPill}>
          {loading ? spin : "Log in"}
        </button>
        <button type="button" onClick={() => show("forgot")} className={authLink + " mt-2"}>
          Forgot your password?
        </button>
      </form>
      <p className="mt-10 text-center text-[15px] text-muted-foreground">
        Need an account? Ask your administrator.
      </p>
    </AuthScreen>
  );
}
