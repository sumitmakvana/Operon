import { useState, type ComponentProps, type ReactNode } from "react";
import { Eye, EyeOff } from "lucide-react";
import noesisLogo from "@/components/ui/noesis_analytics_logo.svg";
import { AuthBackdrop } from "./AuthBackdrop";
import { AuthShowcase } from "./AuthShowcase";

const pill =
  "w-full h-12 rounded-full text-[15px] font-medium flex items-center justify-center gap-3 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70 focus-visible:ring-offset-2 focus-visible:ring-offset-border";
export const primaryPill = pill + " bg-primary text-primary-foreground hover:bg-primary/90";
export const authField =
  "w-full h-12 rounded-full bg-secondary border border-transparent px-5 text-[15px] text-foreground placeholder:text-muted-foreground outline-none transition-colors focus:border-ring caret-foreground autofill:shadow-[inset_0_0_0_100px_#1C1D1F] autofill:[-webkit-text-fill-color:#F7F8F8]";
export const authLink =
  "flex items-center justify-center gap-1.5 text-[15px] text-muted-foreground hover:text-foreground transition-colors cursor-pointer";

/** Full-page frame shared by the signed-out screens (log in, forgot password, set password). */
export function AuthScreen({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div data-theme="dark" className="relative min-h-screen flex flex-col bg-background text-foreground antialiased">
      <style>{`
        @keyframes auth-rise { from { opacity: 0; transform: translateY(18px) } to { opacity: 1; transform: none } }
        @keyframes auth-ring { 0% { transform: translate(-50%,-50%) scale(.8); opacity: .6 } 100% { transform: translate(-50%,-50%) scale(2.6); opacity: 0 } }
        @keyframes auth-word { from { opacity: 0; transform: translateY(6px); filter: blur(3px) } to { opacity: 1; transform: none; filter: none } }
        .auth-ring { animation: auth-ring 3.6s ease-out infinite }
        .auth-tagline { animation: auth-word .6s ease both }
        @keyframes auth-glow { 0%,100% { filter: drop-shadow(0 0 10px rgba(255,255,255,.12)) } 50% { filter: drop-shadow(0 0 26px rgba(255,255,255,.3)) } }
        .auth-rise { animation: auth-rise .7s cubic-bezier(.2,.7,.2,1) both }
        .auth-mark { animation: auth-glow 4s ease-in-out infinite }
        @media (prefers-reduced-motion: reduce) { .auth-rise, .auth-mark, .auth-tagline { animation: none } .auth-ring { display: none } }
      `}</style>
      <AuthBackdrop />
      <div className="relative flex flex-1 flex-col lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      {/* Right half keeps its own darker, softened backdrop; it follows the slanted edge of the left panel. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 hidden lg:block bg-background/75 backdrop-blur-sm [clip-path:polygon(52.381%_0,100%_0,100%_100%,calc(52.381%-72px)_100%)]" />
      <AuthShowcase />
      <div className="relative flex min-h-0 flex-1 flex-col">
      <main className="relative flex-1 flex items-center justify-center px-5 py-12 [@media(max-height:780px)]:py-5">
        <div className="w-full max-w-[520px]">
          <div className="w-full">
          {/* These screens are dark in every theme, so they always use the logo made for dark. */}
          <div className="auth-rise flex flex-col items-center lg:hidden">
            <div className="relative flex items-center justify-center">
              <span className="auth-ring absolute left-[11%] top-1/2 h-16 w-16 rounded-full border border-ring/40" />
              <span className="auth-ring absolute left-[11%] top-1/2 h-16 w-16 rounded-full border border-ring/30" style={{ animationDelay: "1.8s" }} />
              <div className="auth-mark relative flex items-center gap-3">
                <img src="/brand/operon-logo-on-dark.png" alt="" className="h-[48px] w-auto grayscale brightness-150 [@media(max-height:780px)]:h-[40px]" />
                <span className="text-[26px] [@media(max-height:780px)]:text-[22px] font-semibold tracking-[0.18em] text-foreground">OPERON</span>
              </div>
            </div>
            <div className="mt-5 [@media(max-height:780px)]:hidden h-px w-24 bg-gradient-to-r from-transparent via-accent to-transparent" />
          </div>
          <div
            className="auth-rise mt-10 lg:mt-0 [@media(max-height:780px)]:mt-4 lg:[@media(max-height:780px)]:mt-0 rounded-[28px] border border-[#fff]/10 bg-[#fff]/[0.04] px-6 py-9 [@media(max-height:780px)]:py-6 [@media(max-height:600px)]:py-4 shadow-2xl shadow-black/40 backdrop-blur-xl sm:px-12"
            style={{ animationDelay: ".14s" }}
          >
            <div className="mx-auto w-full max-w-[344px] flex flex-col items-center">
              <div className="mb-6 [@media(max-height:780px)]:mb-4 [@media(max-height:660px)]:mb-3 flex items-center justify-center gap-3 text-left">
                <div className="text-center">
                <p className="text-[24px] [@media(max-height:660px)]:text-[21px] font-semibold tracking-tight">Execution OS</p>
                <p className="mt-1 text-[14px] [@media(max-height:600px)]:hidden text-muted-foreground">Daily execution for operational teams</p>
              </div>
              </div>
              <h1 className="mb-5 [@media(max-height:780px)]:mb-3 [@media(max-height:660px)]:mb-2 text-[16px] font-medium text-center text-foreground">{title}</h1>
              {children}
            </div>
          </div>
          </div>
        </div>
      </main>
      <footer className="relative pb-8 [@media(max-height:780px)]:pb-3 flex items-center justify-center gap-2 text-xs text-muted-foreground">
        <span>Powered by</span>
        <img src={noesisLogo} alt="Noesis Analytics" className="h-6 w-auto" />
      </footer>
      </div>
      </div>
    </div>
  );
}

/** Error shown next to the form, so it stays readable and is announced by screen readers. */
export function AuthFormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-center text-sm text-red-400">
      {message}
    </p>
  );
}

export function PasswordInput(props: Omit<ComponentProps<"input">, "type" | "className">) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <input {...props} type={visible ? "text" : "password"} className={authField + " pr-12"} />
      <button
        type="button"
        onClick={() => setVisible(!visible)}
        aria-label={visible ? "Hide password" : "Show password"}
        className="absolute inset-y-0 right-0 flex items-center pr-5 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
      >
        {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}
