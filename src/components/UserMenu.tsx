import { useSyncExternalStore } from "react";
import { Link } from "@tanstack/react-router";
import { Bell, BellOff, ChevronDown, Download, KeyRound, LogOut, Palette, Settings, ShieldAlert, SlidersHorizontal } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useBrowserNotifications } from "@/hooks/use-browser-notifications";
import { cn } from "@/lib/utils";

const ITEM = "h-8 cursor-pointer gap-2.5 px-2 text-[13px] [&>svg]:text-muted-foreground";
const SEPARATOR = "bg-border";

/** "sumit.makwana" or "Sumit Makwana" -> "SM" */
function initials(name: string) {
  const parts = name.split(/[\s._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "U") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

const subscribeOnline = (onChange: () => void) => {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
};
const useIsOnline = () => useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);

function UserAvatar({ url, name, className }: { url?: string | null; name: string; className: string }) {
  return url ? (
    <img src={url} alt="" className={cn("shrink-0 rounded-full object-cover", className)} />
  ) : (
    <span aria-hidden className={cn("grid shrink-0 place-items-center rounded-full bg-primary font-semibold text-primary-foreground", className)}>
      {initials(name)}
    </span>
  );
}

/** Quick mute. Same saved preference as the "Audio Chime" switch in Settings. */
function NotificationSoundItem() {
  const { soundEnabled, setSoundEnabled } = useBrowserNotifications();
  const Icon = soundEnabled ? Bell : BellOff;
  return (
    <DropdownMenuItem
      role="menuitemcheckbox"
      aria-checked={soundEnabled}
      className={ITEM}
      onSelect={(e) => {
        e.preventDefault(); // keep the menu open so the new state is visible
        setSoundEnabled(!soundEnabled);
      }}
    >
      <Icon />
      Notification sound
      <span className="ml-auto text-xs text-muted-foreground">{soundEnabled ? "On" : "Muted"}</span>
    </DropdownMenuItem>
  );
}

/** The one account menu of the app (top right). */
export function UserMenu({
  name,
  email,
  avatarUrl,
  isAdmin,
  onSignOut,
}: {
  name: string;
  email?: string | null;
  avatarUrl?: string | null;
  isAdmin: boolean;
  onSignOut: () => void;
}) {
  const online = useIsOnline();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Account menu for ${name}`}
          title={name}
          className="flex h-7 shrink-0 cursor-pointer select-none items-center gap-1 rounded-full pl-0.5 pr-1.5 text-muted-foreground outline-none transition-colors hover:bg-secondary hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring data-[state=open]:bg-secondary data-[state=open]:text-foreground"
        >
          <span className="relative">
            <UserAvatar url={avatarUrl} name={name} className="h-6 w-6 text-[10px]" />
            <span
              aria-hidden
              className={cn(
                "absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-background",
                online ? "bg-[var(--toast-success)]" : "bg-muted-foreground",
              )}
            />
          </span>
          <ChevronDown className="h-3.5 w-3.5" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={6} className="w-64 border-border bg-[var(--toast-bg)]">
        <DropdownMenuLabel className="flex items-center gap-2.5 font-normal">
          <UserAvatar url={avatarUrl} name={name} className="h-8 w-8 text-xs" />
          <span className="min-w-0">
            <span className="block truncate text-[13px] font-semibold leading-tight">{name}</span>
            {email && <span className="mt-0.5 block truncate text-xs leading-tight text-muted-foreground" title={email}>{email}</span>}
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator className={SEPARATOR} />
        <DropdownMenuItem asChild className={ITEM}>
          <Link to="/settings/notifications"><Settings /> Settings</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild className={ITEM}>
          <Link to="/settings/appearance"><Palette /> Appearance</Link>
        </DropdownMenuItem>
        <NotificationSoundItem />
        <DropdownMenuItem asChild className={ITEM}>
          <Link to="/settings/password"><KeyRound /> Change password</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild className={ITEM}>
          <Link to="/desktop-hub"><Download /> Download desktop app</Link>
        </DropdownMenuItem>
        {isAdmin && (
          <>
            <DropdownMenuSeparator className={SEPARATOR} />
            <DropdownMenuItem asChild className={ITEM}>
              <Link to="/configure"><SlidersHorizontal /> Configure</Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild className={ITEM}>
              <Link to="/admin"><ShieldAlert /> Admin Controls</Link>
            </DropdownMenuItem>
          </>
        )}
        <DropdownMenuSeparator className={SEPARATOR} />
        <DropdownMenuItem
          onClick={onSignOut}
          className={cn(ITEM, "focus:bg-destructive/10 focus:text-[var(--toast-error)] focus:[&>svg]:text-[var(--toast-error)]")}
        >
          <LogOut /> Sign Out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
