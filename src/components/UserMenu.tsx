import { Link } from "@tanstack/react-router";
import { Bell, BellOff, ChevronDown, Download, KeyRound, LogOut, Settings, ShieldAlert, SlidersHorizontal } from "lucide-react";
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

function UserAvatar({ url, name, className }: { url?: string | null; name: string; className: string }) {
  return url ? (
    <img src={url} alt="" className={cn("shrink-0 rounded-full object-cover", className)} />
  ) : (
    <span aria-hidden className={cn("grid shrink-0 place-items-center rounded-full bg-accent font-semibold text-foreground", className)}>
      {name.charAt(0).toUpperCase()}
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
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Account menu for ${name}`}
          className="flex h-7 shrink-0 cursor-pointer select-none items-center gap-2 rounded-full pl-0.5 pr-0.5 text-muted-foreground outline-none transition-colors hover:bg-secondary hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring data-[state=open]:bg-secondary data-[state=open]:text-foreground lg:pr-2"
        >
          <UserAvatar url={avatarUrl} name={name} className="h-6 w-6 text-[10px]" />
          <span className="hidden max-w-[120px] truncate text-xs font-medium lg:inline-block">{name}</span>
          <ChevronDown className="hidden h-3.5 w-3.5 lg:block" />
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
