import { useState, type ComponentProps, type ReactNode } from "react";
import { Eye, EyeOff } from "lucide-react";
import noesisLogo from "@/components/ui/noesis_analytics_logo.svg";

const pill =
  "w-full h-12 rounded-full text-[15px] font-medium flex items-center justify-center gap-3 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5E6AD2]/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#08090A]";
export const primaryPill = pill + " bg-[#5E6AD2] text-white hover:bg-[#6B76DC]";
export const authField =
  "w-full h-12 rounded-full bg-[#1C1D1F] border border-transparent px-5 text-[15px] text-[#F7F8F8] placeholder:text-[#8A8F98] outline-none transition-colors focus:border-[#5E6AD2]";
export const authLink =
  "flex items-center justify-center gap-1.5 text-[15px] text-[#8A8F98] hover:text-[#F7F8F8] transition-colors cursor-pointer";

/** Full-page frame shared by the signed-out screens (log in, forgot password, set password). */
export function AuthScreen({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col bg-[#08090A] text-[#F7F8F8] antialiased">
      <main className="flex-1 flex items-center justify-center px-5 py-12">
        <div className="w-full max-w-[344px] flex flex-col items-center">
          {/* These screens are dark in both themes, so they always use the mark made for dark. */}
          <img src="/operon-mark.svg" alt="Operon" className="h-12 w-auto" />
          <h1 className="mt-10 mb-8 text-[22px] font-medium tracking-tight text-center">{title}</h1>
          {children}
        </div>
      </main>
      <footer className="pb-8 flex items-center justify-center gap-2 text-xs text-[#8A8F98]">
        <span>Powered by</span>
        <img src={noesisLogo} alt="Noesis Analytics" className="h-6 w-auto" />
      </footer>
    </div>
  );
}

/** Error shown next to the form, so it stays readable and is announced by screen readers. */
export function AuthFormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-center text-sm text-[#FF8A8A]">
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
        className="absolute inset-y-0 right-0 flex items-center pr-5 text-[#8A8F98] hover:text-[#F7F8F8] transition-colors cursor-pointer"
      >
        {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}
