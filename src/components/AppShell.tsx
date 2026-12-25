import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import {
  ListChecks,
  LayoutDashboard,
  AlertOctagon,
  BarChart3,
  Bell,
  KeyRound,
  LogOut,
  Activity,
  Sun,
  CalendarRange,
  Grid3x3,
  Settings,
  ShieldAlert,
  Gauge,
  Sparkles,
  Brain,
  Download,
  Sunrise,
  TrendingUp,
  Users,
  Menu,
  ChevronDown,
  Accessibility,
  Search,
  PlusSquare,
  Plus,
  Eye,
  HelpCircle,
  LayoutGrid,
  Loader2,
  X,
  ChevronRight,
  SquarePen,
  PanelLeft,
  User,
  Palmtree,
  Clock,
  BookOpen,
  MessageSquarePlus,
} from "lucide-react";
import { useEffect, useState, useRef } from "react";
import { toast } from "sonner";
import { HolidayBanner } from "@/components/HolidayBanner";
import { AnnouncementNoticeBanner } from "@/components/AnnouncementNoticeBanner";
import { DesktopNotificationPromptBanner } from "@/components/DesktopNotificationPromptBanner";
import { UX4GAccessibilityToolbar } from "@/components/UX4GAccessibilityToolbar";
import { GlobalFeedbackWidget, OPEN_FEEDBACK_EVENT } from "@/components/GlobalFeedbackWidget";
import { useQueryClient } from "@tanstack/react-query";
import { useMyDayFreshness } from "@/lib/my-day-cache";
import { useAuth, signOut } from "@/hooks/use-auth";
import { loadMyProfile } from "@/lib/my-profile";
import { cn } from "@/lib/utils";
import { SyncStatusBadge } from "@/components/SyncStatusBadge";
import { NotificationsModal } from "@/components/NotificationsModal";
import { useNotifications } from "@/hooks/use-notifications";
import { useNativeApp, getStoredPushToken } from "@/hooks/use-native-app";
import { unregisterDeviceTokenFn } from "@/services/device-tokens.functions";
import { storePushToken } from "@/lib/native-bridge";
import { GlobalCompleteTaskEodDialog } from "@/components/CompleteTaskEodDialog";
import { GlobalReviewSubmitDialog } from "@/components/review/ReviewSubmitDialog";
import { useInvalidateReviewDecisions, useReviewDecisionsRealtime } from "@/hooks/use-review-decisions";
import { TaskFormDialog } from "@/components/TaskFormDialog";
import { GlobalSearchModal } from "@/components/GlobalSearchModal";
import { DraggableNotepadModal } from "@/components/notebook/DraggableNotepadModal";
import { DockNotepadBar } from "@/components/notebook/DockNotepadBar";
import type { Task } from "@/lib/types";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetClose } from "@/components/ui/sheet";

const memberNav = [
  { to: "/my-day", icon: Sunrise, label: "My Day" },
  { to: "/tasks", icon: ListChecks, label: "Tasks" },
  { to: "/notebook", icon: BookOpen, label: "Notebook" },
  { to: "/calendar", icon: CalendarRange, label: "Calendar" },
  { to: "/eod-tasks", icon: Sun, label: "EOD" },
  { to: "/blockers", icon: AlertOctagon, label: "Blockers" },
  { to: "/reviews", icon: Eye, label: "Reviews" },
  { to: "/notifications", icon: Bell, label: "Inbox" },
  { to: "/desktop-hub", icon: Download, label: "Install" },
];

const managerNav = [
  { to: "/team-capacity", icon: Users, label: "Team Capacity" },
  { to: "/executive", icon: Gauge, label: "Executive" },
  { to: "/my-day", icon: Sunrise, label: "My Day" },
  { to: "/tasks", icon: ListChecks, label: "Tasks" },
  { to: "/notebook", icon: BookOpen, label: "Notebook" },
  { to: "/calendar", icon: CalendarRange, label: "Calendar" },
  { to: "/leaves", icon: Palmtree, label: "Team Leaves" },
  { to: "/eod", icon: Sun, label: "EOD" },
  { to: "/eod-tasks", icon: Sun, label: "My EOD" },
  { to: "/blockers", icon: AlertOctagon, label: "Blockers" },
  { to: "/reviews", icon: Eye, label: "Reviews" },
  { to: "/exports", icon: Download, label: "Exports & Reports" },
  { to: "/desktop-hub", icon: Download, label: "Install" },
];

/** Sidebar sections. Items and visibility still come from memberNav / managerNav above. */
const navSections: Array<{ title: string | null; paths: string[] }> = [
  { title: null, paths: ["/notifications", "/reviews", "/tasks", "/notebook"] },
  { title: "Workspace", paths: ["/team-capacity", "/executive"] },
  { title: "Work", paths: ["/my-day", "/calendar"] },
  { title: "Tracking", paths: ["/leaves", "/eod", "/eod-tasks", "/blockers"] },
  { title: "Reports", paths: ["/exports", "/desktop-hub"] },
];
const SIDEBAR_KEY = "operon_sidebar_hidden";
const readSidebarHidden = () => {
  try {
    return window.localStorage.getItem(SIDEBAR_KEY) === "1";
  } catch {
    return false;
  }
};

const iconButton = "flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground";
const footerButton = "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-2 text-xs transition-colors hover:bg-secondary hover:text-foreground";

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, isManager, isAdmin } = useAuth();
  // Another reviewer's decision refreshes every per-reviewer view on screen.
  const invalidateReviewDecisions = useInvalidateReviewDecisions();
  useReviewDecisionsRealtime(invalidateReviewDecisions, "shell-review-decisions");
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  // Keeps My Day's cache honest while another page is open: marks it stale (no request) when a relevant change arrives.
  useMyDayFreshness(user?.id, isManager);
  const { unreadCount: unread } = useNotifications();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifModalOpen, setNotifModalOpen] = useState(false);
  const [accessibilityOpen, setAccessibilityOpen] = useState(false);
  const [addTaskOpen, setAddTaskOpen] = useState(false);
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [draggableNotepadOpen, setDraggableNotepadOpen] = useState(false);
  const [activeDockNoteId, setActiveDockNoteId] = useState<string | null>(null);
  const [taskFormFiles, setTaskFormFiles] = useState<File[]>([]);
  const [taskFormInitial, setTaskFormInitial] = useState<Partial<Task> | null>(null);

  const handleOpenDockNote = (noteId?: string) => {
    if (noteId) {
      setActiveDockNoteId(noteId);
    }
    setDraggableNotepadOpen(true);
  };

  const [notepadFocusSignal, setNotepadFocusSignal] = useState(0);

  // Opened by the Operon Quick Notes browser extension (?quicknotes=1): show the notepad and focus it
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("quicknotes") === "1") {
      setDraggableNotepadOpen(true);
      setNotepadFocusSignal((n) => n + 1);
    }
  }, []);

  // Global Alt+N: open the Quick Notes notepad (or focus it if already open) without leaving the page
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.code !== "KeyN") return;
      const t = e.target as HTMLElement | null;
      if (t && (t.closest("input, textarea, select, [contenteditable=''], [contenteditable='true']") || t.isContentEditable)) return;
      e.preventDefault();
      setDraggableNotepadOpen(true);
      setNotepadFocusSignal((n) => n + 1);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleConvertToTaskFromNote = async (noteTitle: string, noteContent: string, noteImages: string[] = []) => {
    // Turn the note's images into files so they are attached to the new task
    const files: File[] = [];
    for (const [i, src] of noteImages.entries()) {
      try {
        const blob = await (await fetch(src)).blob();
        const ext = (blob.type.split("/")[1] || "png").split("+")[0];
        files.push(new File([blob], `note-image-${i + 1}.${ext}`, { type: blob.type || "image/png" }));
      } catch {
        // skip images that cannot be read (e.g. blocked cross-origin URLs)
      }
    }
    setTaskFormFiles(files);
    setTaskFormInitial({
      assigned_to: user?.id ?? null,
      task_name: noteTitle || "Task from Note",
      remarks: noteContent,
      priority: "Medium",
      status: "To Do",
    });
    setAddTaskOpen(true);
  };
  
  const [profile, setProfile] = useState<{
    display_name: string | null;
    email: string | null;
    avatar_url: string | null;
  } | null>(null);

  // Global Ctrl+K Shortcut Handler for ClickUp Command Modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchModalOpen(true);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);



  useEffect(() => {
    if (!user) {
      setProfile(null);
      return;
    }

    const loadProfile = async () => {
      try {
        // One shared read of my profile row (see my-profile.ts) instead of one per component.
        const data = await loadMyProfile(user.id);

        if (data) {
          setProfile(data);
        } else {
          setProfile({
            display_name: user.user_metadata?.display_name || user.user_metadata?.full_name || null,
            email: user.email || null,
            avatar_url: user.user_metadata?.avatar_url || null,
          });
        }
      } catch (err) {
        console.warn("Failed to load profile in AppShell:", err);
      }
    };

    loadProfile();
  }, [user]);

  const nav = isManager ? managerNav : memberNav;

  const [sidebarHidden, setSidebarHidden] = useState(false);
  const [closedSections, setClosedSections] = useState<string[]>([]);
  useEffect(() => setSidebarHidden(readSidebarHidden()), []);
  const toggleSidebar = () =>
    setSidebarHidden((hidden) => {
      try {
        window.localStorage.setItem(SIDEBAR_KEY, hidden ? "0" : "1");
      } catch {
        // storage unavailable: the sidebar just opens again after a reload
      }
      return !hidden;
    });
  const toggleSection = (title: string) =>
    setClosedSections((list) => (list.includes(title) ? list.filter((t) => t !== title) : [...list, title]));
  const isActive = (to: string) => location.pathname === to || location.pathname.startsWith(to + "/");
  const pageTitle =
    nav.find((n) => isActive(n.to))?.label ??
    (location.pathname.split("/")[1] || "Operon").replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());

  const mobileBottomNav = isManager
    ? [
        { to: "/team-capacity", icon: Users, label: "Capacity" },
        { to: "/executive", icon: Gauge, label: "Exec" },
        { to: "/my-day", icon: Sunrise, label: "My Day" },
        { to: "/tasks", icon: ListChecks, label: "Tasks" },
        { to: "/eod", icon: Sun, label: "EOD" },
      ]
    : [
        { to: "/my-day", icon: Sunrise, label: "My Day" },
        { to: "/tasks", icon: ListChecks, label: "Tasks" },
        { to: "/eod-tasks", icon: Sun, label: "EOD" },
      ];

  // Android (Capacitor) app: back button, deep links, FCM registration. No-op elsewhere.
  useNativeApp(user?.id);

  const handleLogout = async () => {
    // Stop pushes for this account on this device (must run while the token is still valid).
    const pushToken = getStoredPushToken();
    if (pushToken) {
      await unregisterDeviceTokenFn({ data: { token: pushToken } }).catch(() => {});
      storePushToken(null);
    }
    await queryClient.cancelQueries();
    queryClient.clear();
    const res = await signOut();
    if (!res || !res.redirected) {
      window.location.replace("/login");
    }
  };

  const displayName = profile?.display_name || user?.user_metadata?.display_name || user?.user_metadata?.full_name || profile?.email?.split("@")[0] || "User";
  const userAvatarInitial = displayName.charAt(0).toUpperCase();

  return (
    <div className="min-h-screen bg-sidebar font-sans">
      {/* Desktop Notification Banner */}
      <DesktopNotificationPromptBanner />

      {/* UX4G Accessibility Toolbar */}
      <UX4GAccessibilityToolbar isOpen={accessibilityOpen} onOpenChange={setAccessibilityOpen} />

      {/* SIDEBAR - desktop only (mobile uses the bottom bar and drawer) */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-20 hidden w-60 flex-col bg-sidebar p-2 pb-12 transition-transform duration-200 ease-out md:flex",
          sidebarHidden && "-translate-x-full",
        )}
        {...(sidebarHidden ? { inert: true } : {})}
      >
        <div className="mb-2 flex h-9 items-center gap-1">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className="flex h-8 cursor-pointer items-center gap-2 rounded-lg px-1.5 text-sm font-semibold outline-none transition-colors hover:bg-secondary">
                <img src="/brand/operon-logo-on-dark.png" alt="" className="h-5 w-auto object-contain grayscale brightness-150" />
                Operon
                <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-56">
              <DropdownMenuItem asChild>
                <Link to={isManager ? "/team-capacity" : "/my-day"} className="cursor-pointer">Home</Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link to="/settings/notifications" className="cursor-pointer">Settings</Link>
              </DropdownMenuItem>
              {isAdmin && (
                <>
                  <DropdownMenuItem asChild>
                    <Link to="/configure" className="cursor-pointer">Configure</Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link to="/admin" className="cursor-pointer">Admin Controls</Link>
                  </DropdownMenuItem>
                </>
              )}
              <DropdownMenuItem asChild>
                <Link to="/desktop-hub" className="cursor-pointer">Download desktop app</Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={handleLogout} className="cursor-pointer">Sign Out</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <button type="button" className={cn(iconButton, "ml-auto")} onClick={() => setSearchModalOpen(true)} title="Search" aria-label="Search">
            <Search className="h-4 w-4" />
          </button>
          <button type="button" className={cn(iconButton, "h-8 w-8 border border-border bg-secondary")} onClick={() => setAddTaskOpen(true)} title="New task" aria-label="New task">
            <SquarePen className="h-4 w-4" />
          </button>
        </div>

        <nav aria-label="Main" className="flex-1 overflow-y-auto scrollbar-none">
          {navSections.map(({ title, paths }) => {
            const items = paths.flatMap((path) => nav.filter((n) => n.to === path));
            if (!items.length) return null;
            const closed = !!title && closedSections.includes(title);
            return (
              <div key={title ?? "top"} className={cn(title && "mt-4")}>
                {title && (
                  <button type="button" aria-expanded={!closed} onClick={() => toggleSection(title)} className="flex h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-secondary">
                    {title}
                    <ChevronDown className={cn("h-3.5 w-3.5 opacity-60 transition-transform duration-200", closed && "-rotate-90")} />
                  </button>
                )}
                <div className={cn("grid transition-[grid-template-rows,opacity,visibility] duration-200", closed ? "invisible grid-rows-[0fr] opacity-0" : "grid-rows-[1fr] opacity-100")}>
                  <div className="min-h-0 overflow-hidden">
                    {items.map((n) => (
                      <Link
                        key={n.to}
                        to={n.to}
                        aria-current={isActive(n.to) ? "page" : undefined}
                        className={cn(
                          "flex h-[30px] items-center gap-2.5 rounded-md px-2 text-[13px] font-medium transition-colors",
                          isActive(n.to) ? "bg-accent text-foreground" : "text-foreground/70 hover:bg-secondary hover:text-foreground",
                        )}
                      >
                        <n.icon className={cn("h-4 w-4 shrink-0", !isActive(n.to) && "text-muted-foreground")} />
                        <span className="truncate">{n.label}</span>
                      </Link>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </nav>
      </aside>

      {/* MAIN COLUMN - a rounded panel; the window still does the scrolling */}
      <div className={cn("flex min-h-screen flex-col transition-[margin] duration-200 ease-out md:pr-2", sidebarHidden ? "md:ml-2" : "md:ml-60")}>
        <div className="sticky top-0 z-30 bg-sidebar md:pt-2">
          <header className="flex h-12 items-center gap-2 border-b border-border bg-background px-3 md:rounded-t-xl md:border-x md:border-t md:px-4">
            <img src="/brand/operon-logo-on-dark.png" alt="Operon" className="h-6 w-auto shrink-0 object-contain grayscale brightness-150 md:hidden" />
            <button type="button" className={cn(iconButton, "hidden md:flex")} onClick={toggleSidebar} title="Toggle sidebar" aria-label="Toggle sidebar">
              <PanelLeft className="h-4 w-4" />
            </button>
            <p className="min-w-0 truncate text-sm font-medium">{pageTitle}</p>

            <button
              type="button"
              onClick={() => setSearchModalOpen(true)}
              className="ml-auto hidden h-7 w-56 cursor-pointer items-center gap-2 rounded-full border border-border px-2.5 text-xs text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground lg:flex"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="truncate">Search…</span>
              <kbd className="ml-auto font-mono text-[10px]">Ctrl K</kbd>
            </button>
            <button type="button" className={cn(iconButton, "ml-auto lg:hidden")} onClick={() => setSearchModalOpen(true)} title="Search" aria-label="Search">
              <Search className="h-4 w-4" />
            </button>
            <button type="button" onClick={() => setAddTaskOpen(true)} aria-label="Add Task" className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-input bg-secondary px-2.5 text-xs font-medium transition-[background-color,transform] hover:bg-accent active:scale-[0.97]">
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Add Task</span>
            </button>

            {/* Realtime Sync Status Badge - hidden on mobile for space */}
            <span className="hidden sm:inline-flex">
              <SyncStatusBadge />
            </span>

            <button type="button" onClick={() => setNotifModalOpen(true)} className={cn(iconButton, "relative")} title="Notifications" aria-label="Notifications">
              <Bell className="h-4 w-4" />
              {unread > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-primary px-0.5 text-[9px] font-semibold text-primary-foreground">
                  {unread}
                </span>
              )}
            </button>

            <button type="button" onClick={() => handleOpenDockNote()} className={cn(iconButton, "md:hidden")} title="Open Draggable Notepad">
              <BookOpen className="h-4 w-4" />
            </button>

            {/* Profile Dropdown */}
            {user ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="group flex h-7 cursor-pointer select-none items-center gap-2 rounded-full pl-0.5 pr-2 text-muted-foreground outline-none transition-colors hover:bg-secondary hover:text-foreground"
                  >
                    {profile?.avatar_url ? (
                      <img
                        src={profile.avatar_url}
                        alt={displayName}
                        className="h-6 w-6 rounded-full object-cover shrink-0"
                      />
                    ) : (
                      <div className="h-6 w-6 rounded-full bg-accent text-foreground flex items-center justify-center text-[10px] font-semibold shrink-0">
                        {userAvatarInitial}
                      </div>
                    )}
                    <span className="hidden max-w-[120px] truncate text-xs font-medium lg:inline-block">
                      {displayName}
                    </span>
                    <ChevronDown className="hidden h-3.5 w-3.5 lg:block" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuLabel className="font-normal">
                    <div className="flex flex-col space-y-1">
                      <p className="text-sm font-semibold leading-none">{displayName}</p>
                      <p className="text-xs leading-none text-muted-foreground truncate">
                        {profile?.email || user.email}
                      </p>
                    </div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <Link to="/settings/notifications" className="cursor-pointer">
                      <Settings className="mr-2 h-4 w-4" />
                      <span>Settings</span>
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link to="/settings/password" className="cursor-pointer">
                      <KeyRound className="mr-2 h-4 w-4" />
                      <span>Change password</span>
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={handleLogout} className="text-destructive cursor-pointer">
                    <LogOut className="mr-2 h-4 w-4" />
                    <span>Sign Out</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </header>
        </div>

        {/* MAIN CONTENT AREA */}
        <main id="main-content" tabIndex={-1} className="flex-1 bg-background pb-16 focus:outline-none md:border-x md:border-border md:pb-0">
          <HolidayBanner />
          {/* <AnnouncementNoticeBanner /> */}
          {children}
        </main>

        {/* Panel bottom edge + quick tools */}
        <div className="sticky bottom-0 z-20 hidden bg-sidebar md:block">
          <div className="h-2 rounded-b-xl border-x border-b border-border bg-background" />
          <div className="flex h-9 items-center justify-end gap-1 text-muted-foreground">
            <button type="button" onClick={() => window.dispatchEvent(new Event(OPEN_FEEDBACK_EVENT))} className={footerButton} aria-label="Give App Feedback">
              <MessageSquarePlus className="h-3.5 w-3.5" />
              Feedback
            </button>
            <button type="button" onClick={() => setAccessibilityOpen(true)} className={footerButton} aria-label="Accessibility Toolbar">
              <Accessibility className="h-3.5 w-3.5" />
              Accessibility
            </button>
          </div>
        </div>
      </div>

      {/* MOBILE BOTTOM NAVIGATION BAR */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 border-t border-border bg-card/95 backdrop-blur md:hidden">
        <div
          className="h-14 grid"
          style={{ gridTemplateColumns: `repeat(${mobileBottomNav.length + 1}, minmax(0, 1fr))` }}
        >
          {mobileBottomNav.map((n) => {
            const active = location.pathname === n.to || location.pathname.startsWith(n.to + "/");
            return (
              <Link
                key={n.to}
                to={n.to}
                className={cn(
                  "flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors",
                  active ? "text-foreground font-semibold" : "text-muted-foreground",
                )}
              >
                <div className="relative">
                  <n.icon className="h-5 w-5" />
                  {n.to === "/notifications" && unread > 0 && (
                    <span className="absolute -top-1 -right-2 h-3.5 min-w-3.5 rounded-full bg-primary text-primary-foreground text-[9px] font-semibold flex items-center justify-center px-0.5">
                      {unread}
                    </span>
                  )}
                </div>
                <span>{n.label}</span>
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="flex flex-col items-center justify-center gap-0.5 text-[10px] text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
          >
            <Menu className="h-5 w-5" />
            <span>Menu</span>
          </button>
        </div>
      </nav>

      {/* MOBILE DRAWER SHEET */}
      <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
        <SheetContent
          side="right"
          className="w-72 p-0 flex flex-col h-full bg-card text-foreground border-l border-border"
        >
          <div className="p-4 bg-card border-b border-border flex flex-col gap-3">
            <div className="flex items-center gap-2.5">
              <img src="/brand/operon-logo-on-dark.png" alt="" className="h-6 w-auto object-contain grayscale brightness-150" />
              <span className="text-sm font-semibold">Operon</span>
            </div>
            {profile && (
              <div className="flex items-center gap-3 pt-1 border-t border-border">
                {profile.avatar_url ? (
                  <img
                    src={profile.avatar_url}
                    alt={displayName}
                    className="h-8 w-8 rounded-full border border-border object-cover shrink-0"
                  />
                ) : (
                  <div className="h-8 w-8 rounded-full bg-primary/20 text-foreground flex items-center justify-center text-xs font-semibold border border-ring/40 shrink-0">
                    {userAvatarInitial}
                  </div>
                )}
                <div className="flex flex-col min-w-0 select-none">
                  <span className="text-xs font-semibold truncate leading-tight">
                    {displayName}
                  </span>
                  {profile.email && (
                    <span className="text-[11px] text-muted-foreground truncate leading-tight mt-0.5">
                      {profile.email}
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="flex-1 overflow-y-auto px-2 py-4 space-y-5">
            
            {/* Quick Action Button */}
            <div className="px-1">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setAddTaskOpen(true);
                }}
                className="w-full py-2 px-3 rounded-md bg-primary text-primary-foreground text-xs font-semibold flex items-center justify-center gap-2 shadow-none hover:bg-primary/90 transition-colors"
              >
                <PlusSquare className="h-4 w-4" />
                <span>Create New Task</span>
              </button>
            </div>

            {/* Navigation Modules */}
            <div className="space-y-1">
              <div className="px-3 mb-1.5 text-[10px] font-semibold text-muted-foreground normal-case">
                Modules
              </div>
              {nav.map((n) => {
                const active =
                  location.pathname === n.to || location.pathname.startsWith(n.to + "/");
                return (
                  <SheetClose key={n.to} asChild>
                    <Link
                      to={n.to}
                      className={cn(
                        "flex items-center gap-3 px-3 py-2 rounded-md text-xs font-semibold transition-colors",
                        active
                          ? "bg-accent text-foreground font-semibold"
                          : "text-foreground/70 hover:text-foreground hover:bg-secondary",
                      )}
                    >
                      <div className="relative">
                        <n.icon className="h-4 w-4" />
                        {n.to === "/notifications" && unread > 0 && (
                          <span className="absolute -top-1 -right-2 h-3.5 min-w-3.5 rounded-full bg-primary text-primary-foreground text-[9px] font-semibold flex items-center justify-center px-0.5">
                            {unread}
                          </span>
                        )}
                      </div>
                      <span>{n.label}</span>
                    </Link>
                  </SheetClose>
                );
              })}
            </div>

            {/* Admin Controls */}
            {isAdmin && (
              <div className="space-y-1">
                <div className="px-3 mb-1.5 text-[10px] font-semibold text-muted-foreground normal-case">
                  Admin Tools
                </div>
                <SheetClose asChild>
                  <Link
                    to="/configure"
                    className={cn(
                      "flex items-center gap-3 px-3 py-2 rounded-md text-xs font-semibold transition-colors",
                      location.pathname === "/configure"
                        ? "bg-accent text-foreground font-semibold"
                        : "text-foreground/70 hover:text-foreground hover:bg-secondary",
                    )}
                  >
                    <Settings className="h-4 w-4" />
                    <span>Configure System</span>
                  </Link>
                </SheetClose>
                <SheetClose asChild>
                  <Link
                    to="/admin"
                    className={cn(
                      "flex items-center gap-3 px-3 py-2 rounded-md text-xs font-semibold transition-colors",
                      location.pathname === "/admin"
                        ? "bg-accent text-foreground font-semibold"
                        : "text-foreground/70 hover:text-foreground hover:bg-secondary",
                    )}
                  >
                    <ShieldAlert className="h-4 w-4" />
                    <span>Admin Panel</span>
                  </Link>
                </SheetClose>
              </div>
            )}

            {/* Account Controls */}
            <div className="space-y-1">
              <div className="px-3 mb-1.5 text-[10px] font-semibold text-muted-foreground normal-case">
                Account & Data
              </div>
              {(isManager || isAdmin) && (
                <SheetClose asChild>
                  <Link
                    to="/exports"
                    className={cn(
                      "flex items-center gap-3 px-3 py-2 rounded-md text-xs font-semibold transition-colors",
                      location.pathname === "/exports"
                        ? "bg-accent text-foreground font-semibold"
                        : "text-foreground/70 hover:text-foreground hover:bg-secondary",
                    )}
                  >
                    <Download className="h-4 w-4 text-foreground" />
                    <span>Exports & Reports</span>
                  </Link>
                </SheetClose>
              )}
              <SheetClose asChild>
                <Link
                  to="/settings/notifications"
                  className={cn(
                    "flex items-center gap-3 px-3 py-2 rounded-md text-xs font-semibold transition-colors",
                    location.pathname.startsWith("/settings")
                      ? "bg-accent text-foreground font-semibold"
                      : "text-foreground/70 hover:text-foreground hover:bg-secondary",
                  )}
                >
                  <Settings className="h-4 w-4" />
                  <span>Settings</span>
                </Link>
              </SheetClose>
              <SheetClose asChild>
                <Link
                  to="/settings/password"
                  className="flex items-center gap-3 px-3 py-2 rounded-md text-xs font-semibold text-foreground/70 hover:text-foreground hover:bg-secondary transition-colors"
                >
                  <KeyRound className="h-4 w-4" />
                  <span>Change password</span>
                </Link>
              </SheetClose>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  handleLogout();
                }}
                className="w-full flex items-center gap-3 px-3 py-2 rounded-md text-xs font-semibold text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
                <span>Sign Out</span>
              </button>
            </div>

          </div>
        </SheetContent>
      </Sheet>

      {/* Modals & Floating Widgets */}
      <NotificationsModal open={notifModalOpen} onOpenChange={setNotifModalOpen} />
      <GlobalSearchModal
        open={searchModalOpen}
        onOpenChange={setSearchModalOpen}
        onOpenCreateTask={() => setAddTaskOpen(true)}
      />
      <GlobalCompleteTaskEodDialog />
      <GlobalReviewSubmitDialog />
      <GlobalFeedbackWidget />
      <DockNotepadBar
        onOpenNote={handleOpenDockNote}
        activeNoteId={activeDockNoteId}
      />
      <DraggableNotepadModal
        open={draggableNotepadOpen}
        focusSignal={notepadFocusSignal}
        onClose={() => setDraggableNotepadOpen(false)}
        activeNoteId={activeDockNoteId}
        onConvertToTask={handleConvertToTaskFromNote}
      />
      {user && (
        <TaskFormDialog
          open={addTaskOpen}
          onOpenChange={(v) => {
            setAddTaskOpen(v);
            if (!v) setTaskFormFiles([]);
          }}
          initial={taskFormInitial}
          initialFiles={taskFormFiles}
          userId={user.id}
          onSaved={() => {
            setTaskFormInitial(null);
            setTaskFormFiles([]);
            queryClient.invalidateQueries();
          }}
        />
      )}
    </div>
  );
}
