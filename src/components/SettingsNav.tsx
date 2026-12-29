import { Link } from "@tanstack/react-router";
import { useAuth } from "@/hooks/use-auth";

const TABS = [
  { to: "/settings/appearance", label: "Appearance", managerOnly: false },
  { to: "/settings/notifications", label: "Notifications", managerOnly: false },
  { to: "/settings/password", label: "Password", managerOnly: false },
  { to: "/settings/operations", label: "Operations", managerOnly: true },
  { to: "/settings/email-operations", label: "Email Operations", managerOnly: true },
] as const;

/** The tab strip shared by all settings pages. */
export function SettingsNav() {
  const { isManager } = useAuth();
  return (
    <nav
      aria-label="Settings"
      className="flex gap-1 overflow-x-auto border-b border-border pb-2 scrollbar-none"
    >
      {TABS.filter((tab) => isManager || !tab.managerOnly).map((tab) => (
        <Link
          key={tab.to}
          to={tab.to}
          className="shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors"
          activeProps={{ className: "bg-primary text-primary-foreground font-semibold" }}
          inactiveProps={{
            className: "text-muted-foreground hover:text-foreground hover:bg-accent/40",
          }}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
