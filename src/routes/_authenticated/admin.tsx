import { OperonLoader } from "@/components/brand/OperonLoader";
import { createFileRoute, redirect } from "@tanstack/react-router";
import React, { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { getRolesShared, invalidateRoles, useAuth } from "@/hooks/use-auth";
import { invalidateMyProfile } from "@/lib/my-profile";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Search, Trash2, RefreshCw, Megaphone, Calendar, UserX, UserCheck, ArrowRightLeft, UserPlus, MoreHorizontal, KeyRound, LogOut, Copy } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { AppRole, Profile } from "@/lib/types";
import { toast } from "sonner";
import { deleteUser, updateUserAdminSettings, inviteUser, sendUserLink, signOutUserEverywhere } from "@/lib/admin-actions";
import { todayISO } from "@/lib/format";
import { assignable, invalidatePeople } from "@/lib/people";
import { fetchAllAnnouncements, createAnnouncement, deleteAnnouncement } from "@/services/announcements.functions";
import { DemoFeedbackDashboard } from "@/components/DemoFeedbackDashboard";

export const Route = createFileRoute("/_authenticated/admin")({
  beforeLoad: async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) throw redirect({ to: "/login" });
    const roles = await getRolesShared(session.user.id);
    if (!roles.includes("admin")) throw redirect({ to: "/today" });
  },
  component: AdminPage,
});

const EMPTY_INVITE = { name: "", email: "", role: "member" as AppRole, managerId: null as string | null };

function AdminPage() {
  const { user } = useAuth();
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [rolesMap, setRolesMap] = useState<Record<string, AppRole>>({});
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [userToDelete, setUserToDelete] = useState<Profile | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [userToToggle, setUserToToggle] = useState<Profile | null>(null);
  const [toggling, setToggling] = useState(false);
  // Reassign open tasks, one task at a time: whether the dialog only reassigns (inactive member), the
  // member's open tasks (null while loading), the chosen member per task ("" = keep) and the list filters.
  const [reassignOnly, setReassignOnly] = useState(false);
  const [openTasks, setOpenTasks] = useState<Array<{
    id: string;
    task_code: string | null;
    task_name: string;
    status: string;
    due_date: string | null;
    project_name: string | null;
  }> | null>(null);
  const [taskAssign, setTaskAssign] = useState<Record<string, string>>({});
  const [taskSearch, setTaskSearch] = useState("");
  const [taskStatus, setTaskStatus] = useState("all");

  // Custom Banner states
  const [announcements, setAnnouncements] = useState<any[]>([]);
  const [loadingAnnouncements, setLoadingAnnouncements] = useState(false);

  // New Announcement Form states
  const [annTitle, setAnnTitle] = useState("");
  const [annMessage, setAnnMessage] = useState("");
  const [annEmoji, setAnnEmoji] = useState("📢");
  const [annTheme, setAnnTheme] = useState("default");
  const [annStartDate, setAnnStartDate] = useState("");
  const [annEndDate, setAnnEndDate] = useState("");
  const [annImageUrl, setAnnImageUrl] = useState("");
  const [annIsActive, setAnnIsActive] = useState(true);

  // Local draft state for edits
  const [editedManagers, setEditedManagers] = useState<Record<string, string | null>>({});
  const [editedRoles, setEditedRoles] = useState<Record<string, AppRole>>({});

  // Add user: the form, and the one-time link shown when the email could not be sent.
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteForm, setInviteForm] = useState(EMPTY_INVITE);
  const [inviting, setInviting] = useState(false);
  const [manualLink, setManualLink] = useState<{ who: string; link: string } | null>(null);
  const [userToSignOut, setUserToSignOut] = useState<Profile | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  const inviteUserFn = useServerFn(inviteUser);
  const sendUserLinkFn = useServerFn(sendUserLink);
  const signOutUserFn = useServerFn(signOutUserEverywhere);
  const deleteUserFn = useServerFn(deleteUser);
  const updateUserAdminSettingsFn = useServerFn(updateUserAdminSettings);
  const fetchAllAnnouncementsFn = useServerFn(fetchAllAnnouncements);
  const createAnnouncementFn = useServerFn(createAnnouncement);
  const deleteAnnouncementFn = useServerFn(deleteAnnouncement);

  const load = async () => {
    setLoading(true);
    try {
      const [{ data: p }, { data: r }] = await Promise.all([
        supabase.from("profiles").select("id,display_name,email,avatar_url,manager_id,is_active"),
        supabase.from("user_roles").select("user_id,role"),
      ]);
      setProfiles((p ?? []) as Profile[]);
      const m: Record<string, AppRole> = {};
      (r ?? []).forEach((row: { user_id: string; role: AppRole }) => {
        const cur = m[row.user_id];
        const priority = { admin: 3, manager: 2, member: 1 } as const;
        if (!cur || priority[row.role] > priority[cur]) m[row.user_id] = row.role;
      });
      setRolesMap(m);
    } catch (e) {
      toast.error("Failed to load users");
    } finally {
      setLoading(false);
    }
  };

  const loadAnnouncements = async () => {
    setLoadingAnnouncements(true);
    try {
      const data = await fetchAllAnnouncementsFn();
      setAnnouncements(data ?? []);
    } catch (e) {
      toast.error("Failed to load announcements");
    } finally {
      setLoadingAnnouncements(false);
    }
  };

  useEffect(() => {
    load();
    loadAnnouncements();
  }, []);

  const saveChanges = async (userId: string) => {
    const updatedManagerId = editedManagers[userId];
    const updatedRole = editedRoles[userId];

    setLoading(true);
    try {
      await updateUserAdminSettingsFn({
        data: {
          targetUserId: userId,
          managerId: updatedManagerId !== undefined ? updatedManagerId : undefined,
          role: updatedRole !== undefined ? updatedRole : undefined,
        }
      });

      if (updatedManagerId !== undefined) {
        setEditedManagers(prev => {
          const { [userId]: _, ...rest } = prev;
          return rest;
        });
      }
      if (updatedRole !== undefined) {
        setEditedRoles(prev => {
          const { [userId]: _, ...rest } = prev;
          return rest;
        });
      }

      invalidatePeople();
      // The edited user may be me (role / manager change): re-read roles and my profile next time.
      invalidateRoles();
      invalidateMyProfile();
      toast.success("Changes saved successfully");
      load();
    } catch (e) {
      toast.error((e as Error).message || "Failed to save changes");
    } finally {
      setLoading(false);
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviting(true);
    try {
      const res = await inviteUserFn({
        data: {
          email: inviteForm.email,
          displayName: inviteForm.name,
          role: inviteForm.role,
          managerId: inviteForm.managerId,
        },
      });
      invalidatePeople();
      setInviteOpen(false);
      setInviteForm(EMPTY_INVITE);
      if (res.emailSent) toast.success(`Invitation sent to ${inviteForm.email.trim()}.`);
      else setManualLink({ who: inviteForm.email.trim(), link: res.link });
      load();
    } catch (err) {
      toast.error((err as Error).message || "Failed to add user");
    } finally {
      setInviting(false);
    }
  };

  const handleSendLink = async (p: Profile) => {
    try {
      const res = await sendUserLinkFn({ data: p.id });
      if (res.emailSent) {
        toast.success(`${res.kind === "invite" ? "Invitation" : "Password reset link"} sent to ${res.email}.`);
      } else {
        setManualLink({ who: res.email, link: res.link });
      }
    } catch (err) {
      toast.error((err as Error).message || "Failed to send the link");
    }
  };

  const handleSignOutEverywhere = async () => {
    if (!userToSignOut) return;
    setSigningOut(true);
    try {
      await signOutUserFn({ data: userToSignOut.id });
      toast.success(`"${userToSignOut.display_name}" has been signed out on all devices.`);
      setUserToSignOut(null);
    } catch (err) {
      toast.error((err as Error).message || "Failed to sign the user out");
    } finally {
      setSigningOut(false);
    }
  };

  const handleDelete = async () => {
    if (!userToDelete) return;
    setDeleting(true);
    try {
      await deleteUserFn({ data: userToDelete.id });
      invalidatePeople();
      invalidateRoles();
      invalidateMyProfile();
      toast.success(`User "${userToDelete.display_name}" has been deleted.`);
      setUserToDelete(null);
      load();
    } catch (e) {
      toast.error((e as Error).message || "Failed to delete user");
    } finally {
      setDeleting(false);
    }
  };

  /** Open the deactivate / reactivate / reassign dialog and load the member's open tasks. */
  const openUserDialog = (p: Profile, onlyReassign = false) => {
    setUserToToggle(p);
    setReassignOnly(onlyReassign);
    setOpenTasks(null);
    setTaskAssign({});
    setTaskSearch("");
    setTaskStatus("all");
    supabase
      .from("tasks")
      .select("id,task_code,task_name,status,due_date,project_name")
      .eq("assigned_to", p.id)
      .neq("status", "Completed")
      .order("due_date", { ascending: true, nullsFirst: false })
      .then(({ data, error }) => {
        if (error) toast.error("Could not load open tasks");
        setOpenTasks((data ?? []) as NonNullable<typeof openTasks>);
      });
  };

  const handleToggleActive = async () => {
    if (!userToToggle) return;
    const activate = userToToggle.is_active === false && !reassignOnly;
    const reassignments = activate
      ? []
      : Object.entries(taskAssign)
          .filter(([, toUserId]) => !!toUserId)
          .map(([taskId, toUserId]) => ({ taskId, toUserId }));
    if (reassignOnly && reassignments.length === 0) {
      toast.error("Choose a member for at least one task.");
      return;
    }
    setToggling(true);
    try {
      const res = await updateUserAdminSettingsFn({
        data: {
          targetUserId: userToToggle.id,
          ...(reassignOnly ? {} : { isActive: activate }),
          ...(reassignments.length > 0 ? { reassignments } : {}),
        },
      });
      invalidatePeople();
      const moved = (res as { reassignedCount?: number })?.reassignedCount ?? 0;
      const movedText = moved > 0 ? ` ${moved} open task${moved === 1 ? "" : "s"} reassigned.` : "";
      toast.success(
        reassignOnly
          ? `Reassigned ${moved} open task${moved === 1 ? "" : "s"} of "${userToToggle.display_name}".`
          : `"${userToToggle.display_name}" has been ${activate ? "reactivated" : "deactivated"}.${movedText}`,
      );
      setUserToToggle(null);
      load();
    } catch (e) {
      toast.error((e as Error).message || "Failed to update user");
    } finally {
      setToggling(false);
    }
  };

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annMessage.trim() || !annStartDate || !annEndDate) {
      toast.error("Please fill in all required fields");
      return;
    }

    try {
      await createAnnouncementFn({
        data: {
          title: annTitle.trim(),
          message: annMessage.trim(),
          emoji: annEmoji,
          theme_color: annTheme,
          start_date: annStartDate,
          end_date: annEndDate,
          image_url: annImageUrl.trim() || null,
          is_active: annIsActive
        }
      });

      toast.success("Custom banner created successfully");
      
      // Reset form
      setAnnTitle("");
      setAnnMessage("");
      setAnnEmoji("📢");
      setAnnTheme("default");
      setAnnStartDate("");
      setAnnEndDate("");
      setAnnImageUrl("");
      setAnnIsActive(true);

      loadAnnouncements();
    } catch (e) {
      toast.error((e as Error).message || "Failed to create banner");
    }
  };

  const handleDeleteAnnouncement = async (id: string) => {
    try {
      await deleteAnnouncementFn({ data: { id } });
      toast.success("Announcement banner deleted");
      loadAnnouncements();
    } catch (e) {
      toast.error("Failed to delete banner");
    }
  };

  const filteredProfiles = profiles.filter((p) => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    const nameMatch = p.display_name?.toLowerCase().includes(q) ?? false;
    const emailMatch = p.email?.toLowerCase().includes(q) ?? false;
    return nameMatch || emailMatch;
  });

  // Reassign dialog: members who can take tasks, task filters, and how many tasks have a new member chosen.
  const reassignMembers = assignable(profiles).filter((m) => m.id !== userToToggle?.id);
  const openTaskStatuses = Array.from(new Set((openTasks ?? []).map((t) => t.status)));
  const shownTasks = (openTasks ?? []).filter((t) => {
    if (taskStatus !== "all" && t.status !== taskStatus) return false;
    const q = taskSearch.trim().toLowerCase();
    if (!q) return true;
    return [t.task_name, t.task_code, t.project_name].some((v) => v?.toLowerCase().includes(q));
  });
  const chosenCount = Object.values(taskAssign).filter(Boolean).length;

  return (
    <div className="max-w-4xl mx-auto px-4 py-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-[15px] font-medium text-foreground">Admin controls</h1>
        <Button variant="outline" size="sm" onClick={() => { load(); loadAnnouncements(); }} disabled={loading} className="gap-2">
          <RefreshCw className={`h-4.5 w-4.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      <Tabs defaultValue="feedback" className="w-full">
        <TabsList className="flex overflow-x-auto w-full justify-start md:grid md:grid-cols-3 bg-muted/40 p-1 rounded-xl scrollbar-none gap-1 h-auto min-h-11">
          <TabsTrigger value="feedback" className="text-xs font-semibold py-2 cursor-pointer text-primary whitespace-nowrap shrink-0 md:shrink px-3">⭐ App Guide Utility Feedback</TabsTrigger>
          <TabsTrigger value="users" className="text-xs font-semibold py-2 cursor-pointer whitespace-nowrap shrink-0 md:shrink px-3">Users & Roles</TabsTrigger>
          <TabsTrigger value="announcements" className="text-xs font-semibold py-2 cursor-pointer whitespace-nowrap shrink-0 md:shrink px-3">Holiday Banners & Custom Notices</TabsTrigger>
        </TabsList>

        <TabsContent value="users" className="space-y-4 mt-4">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search users by name or email..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 bg-background/50 border-border/80 focus-visible:ring-1"
              />
            </div>
            <Button size="sm" className="h-9 gap-1.5 cursor-pointer" onClick={() => setInviteOpen(true)}>
              <UserPlus className="h-4 w-4" />
              Add user
            </Button>
          </div>

          <Card className="p-4 border-border/50 bg-card/60 backdrop-blur-sm shadow-none">
            {/* Table Header */}
            {filteredProfiles.length > 0 && (
              <div className="hidden md:grid grid-cols-[1fr_200px_160px_190px] gap-4 px-3 py-2 border-b border-border/60 text-xs font-semibold text-muted-foreground normal-case mb-2">
                <div>User / Email</div>
                <div>Manager</div>
                <div>Role</div>
                <div className="text-right">Actions</div>
              </div>
            )}

            <div className="space-y-3">
              {filteredProfiles.length === 0 ? (
                <div className="text-center py-6 text-sm text-muted-foreground">
                  {profiles.length === 0 ? "No users found." : "No users match your search query."}
                </div>
              ) : (
                filteredProfiles.map((p) => {
                  const currentManager = editedManagers[p.id] !== undefined ? editedManagers[p.id] : (p.manager_id ?? null);
                  const currentRole = editedRoles[p.id] !== undefined ? editedRoles[p.id] : (rolesMap[p.id] ?? "member");
                  const hasChanges = (editedManagers[p.id] !== undefined && editedManagers[p.id] !== (p.manager_id ?? null)) || 
                                      (editedRoles[p.id] !== undefined && editedRoles[p.id] !== (rolesMap[p.id] ?? "member"));

                  return (
                    <div key={p.id} className={`${p.is_active === false ? "opacity-60 " : ""}grid grid-cols-1 md:grid-cols-[1fr_200px_160px_190px] items-center gap-2 md:gap-4 py-3 border-b border-border/40 last:border-0 last:pb-0`}>
                      {/* User/Email Column */}
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-semibold text-sm text-foreground truncate">{p.display_name}</span>
                          {p.is_active === false && (
                            <Badge variant="secondary" className="shrink-0 text-[10px] px-1.5 py-0">Inactive</Badge>
                          )}
                        </div>
                        <div className="text-xs text-muted-foreground truncate">{p.email}</div>
                      </div>

                      {/* Manager Column */}
                      <div>
                        <label className="text-[10px] normal-case font-semibold text-muted-foreground md:hidden block mb-1">Manager</label>
                        <Select
                          value={currentManager ?? "__none"}
                          onValueChange={(v) => {
                            setEditedManagers(prev => ({ ...prev, [p.id]: v === "__none" ? null : v }));
                          }}
                        >
                          <SelectTrigger className="h-8 w-full md:w-44 text-xs bg-background/50 border-border/60">
                            <SelectValue placeholder="Manager" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__none">No Manager</SelectItem>
                            {assignable(profiles, [currentManager])
                              .filter((m) => m.id !== p.id)
                              .map((m) => (
                                <SelectItem key={m.id} value={m.id}>
                                  {m.display_name}
                                </SelectItem>
                              ))}
                          </SelectContent>
                        </Select>
                      </div>

                      {/* Role Column */}
                      <div>
                        <label className="text-[10px] normal-case font-semibold text-muted-foreground md:hidden block mb-1">Role</label>
                        <Select 
                          value={currentRole} 
                          onValueChange={(v) => {
                            setEditedRoles(prev => ({ ...prev, [p.id]: v as AppRole }));
                          }} 
                          disabled={p.id === user?.id}
                        >
                          <SelectTrigger className="h-8 w-full md:w-32 text-xs bg-background/50 border-border/60"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="member">Member</SelectItem>
                            <SelectItem value="manager">Manager</SelectItem>
                            <SelectItem value="admin">Admin</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      {/* Actions / Save Column */}
                      <div className="flex items-center justify-between md:justify-end gap-1.5 pt-2 md:pt-0">
                        {hasChanges && (
                          <Button
                            size="sm"
                            onClick={() => saveChanges(p.id)}
                            className="h-8 px-3 text-xs font-medium cursor-pointer"
                          >
                            Save
                          </Button>
                        )}
                        {p.id !== user?.id && (
                          <Button
                            variant="ghost"
                            size="icon"
                            title={p.is_active === false ? "Reactivate user" : "Deactivate user"}
                            className="h-8 w-8 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors ml-auto md:ml-0 cursor-pointer"
                            onClick={() => openUserDialog(p)}
                          >
                            {p.is_active === false ? <UserCheck className="h-4 w-4" /> : <UserX className="h-4 w-4" />}
                          </Button>
                        )}
                        {p.is_active === false && (
                          <Button
                            variant="ghost"
                            size="icon"
                            title="Reassign open tasks"
                            className="h-8 w-8 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                            onClick={() => openUserDialog(p, true)}
                          >
                            <ArrowRightLeft className="h-4 w-4" />
                          </Button>
                        )}
                        {p.id !== user?.id && (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                title="More actions"
                                aria-label={`More actions for ${p.display_name}`}
                                className="h-8 w-8 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                              >
                                <MoreHorizontal className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              {p.is_active !== false && (
                                <DropdownMenuItem className="cursor-pointer" onClick={() => handleSendLink(p)}>
                                  <KeyRound className="mr-2 h-4 w-4" />
                                  Send password setup link
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuItem className="cursor-pointer" onClick={() => setUserToSignOut(p)}>
                                <LogOut className="mr-2 h-4 w-4" />
                                Sign out on all devices
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        )}
                        {p.id !== user?.id && (
                          <Button
                            variant="ghost"
                            size="icon"
                            title="Delete user permanently"
                            className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer"
                            onClick={() => setUserToDelete(p)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </Card>

          <p className="text-xs text-muted-foreground">Tip: use "Add user" to invite people. They get an email to choose their own password.</p>
        </TabsContent>

        <TabsContent value="announcements" className="space-y-6 mt-4">
          {/* Create Custom Banner Form */}
          <Card className="p-5 border-border/50 bg-card/60 backdrop-blur-sm shadow-none space-y-4">
            <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
              <Megaphone className="h-4.5 w-4.5 text-primary" />
              Create Custom Banner / Greeting Override
            </h2>
            <form onSubmit={handleCreateAnnouncement} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-muted-foreground">Banner Title (e.g. Festival / Event Name)*</label>
                  <Input
                    placeholder="Diwali Holidays"
                    value={annTitle}
                    onChange={(e) => setAnnTitle(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-muted-foreground">Graphic Emoji*</label>
                  <Input
                    placeholder="🪔"
                    value={annEmoji}
                    onChange={(e) => setAnnEmoji(e.target.value)}
                    className="w-full md:w-32"
                    required
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-muted-foreground">Greeting Message / Notice Content*</label>
                <Input
                  placeholder="Wishing you a Happy, Prosperous and Joyful Diwali! Enjoy the breaks."
                  value={annMessage}
                  onChange={(e) => setAnnMessage(e.target.value)}
                  required
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-muted-foreground">Theme Color / Doodle Template*</label>
                  <Select value={annTheme} onValueChange={setAnnTheme}>
                    <SelectTrigger className="text-xs bg-background/50 border-border/60">
                      <SelectValue placeholder="Select Theme" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="default">Default Gradient (Indigo/Pink)</SelectItem>
                      <SelectItem value="diwali">Diwali (Orange/Gold & Diya 🪔)</SelectItem>
                      <SelectItem value="uttarayan">Uttarayan (Sky Blue & Kite 🪁)</SelectItem>
                      <SelectItem value="gandhi">Gandhi Jayanti (Green & Glasses 🕊️)</SelectItem>
                      <SelectItem value="tricolor">Tricolor (Patriotic & Chakra 🇮🇳)</SelectItem>
                      <SelectItem value="holi">Holi (Colors Splash 🎨)</SelectItem>
                      <SelectItem value="christmas">Christmas (Red/Green & Tree 🎄)</SelectItem>
                      <SelectItem value="monsoon">Monsoon (Teal/Blue & Cloud 🌧️)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-muted-foreground">Start Date*</label>
                  <Input
                    type="date"
                    value={annStartDate}
                    onChange={(e) => setAnnStartDate(e.target.value)}
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-muted-foreground">End Date*</label>
                  <Input
                    type="date"
                    value={annEndDate}
                    onChange={(e) => setAnnEndDate(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-muted-foreground">Custom Image URL (Optional)</label>
                  <Input
                    placeholder="https://example.com/banner-art.png"
                    value={annImageUrl}
                    onChange={(e) => setAnnImageUrl(e.target.value)}
                  />
                  <div className="flex flex-wrap gap-1.5 mt-1.5">
                    <span className="text-[10px] text-muted-foreground mr-1 self-center">Quick presets:</span>
                    <button
                      type="button"
                      onClick={() => setAnnImageUrl("https://images.unsplash.com/photo-1513151233558-d860c5398176?w=300&auto=format&fit=crop&q=60")}
                      className="text-[9px] px-1.5 py-0.5 rounded bg-muted hover:bg-muted/80 text-foreground border border-border/40 cursor-pointer"
                    >
                      🎉 Confetti
                    </button>
                    <button
                      type="button"
                      onClick={() => setAnnImageUrl("https://images.unsplash.com/photo-1492684223066-81342ee5ff30?w=300&auto=format&fit=crop&q=60")}
                      className="text-[9px] px-1.5 py-0.5 rounded bg-muted hover:bg-muted/80 text-foreground border border-border/40 cursor-pointer"
                    >
                      ✨ Sparklers
                    </button>
                    <button
                      type="button"
                      onClick={() => setAnnImageUrl("https://images.unsplash.com/photo-1534274988757-a28bf1a57c17?w=300&auto=format&fit=crop&q=60")}
                      className="text-[9px] px-1.5 py-0.5 rounded bg-muted hover:bg-muted/80 text-foreground border border-border/40 cursor-pointer"
                    >
                      🌧️ Rain
                    </button>
                    <button
                      type="button"
                      onClick={() => setAnnImageUrl("https://images.unsplash.com/photo-1605647540924-852290f6b0d5?w=300&auto=format&fit=crop&q=60")}
                      className="text-[9px] px-1.5 py-0.5 rounded bg-muted hover:bg-muted/80 text-foreground border border-border/40 cursor-pointer"
                    >
                      🪔 Diwali Lamps
                    </button>
                    <button
                      type="button"
                      onClick={() => setAnnImageUrl("https://images.unsplash.com/photo-1598463289996-0e34c9c1b790?w=300&auto=format&fit=crop&q=60")}
                      className="text-[9px] px-1.5 py-0.5 rounded bg-muted hover:bg-muted/80 text-foreground border border-border/40 cursor-pointer"
                    >
                      🪁 Kites
                    </button>
                    <button
                      type="button"
                      onClick={() => setAnnImageUrl("")}
                      className="text-[9px] px-1.5 py-0.5 rounded bg-destructive/10 hover:bg-destructive/20 text-destructive border border-destructive/20 cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                </div>
                
                <div className="flex items-center gap-2 pt-4">
                  <input
                    type="checkbox"
                    id="annIsActive"
                    checked={annIsActive}
                    onChange={(e) => setAnnIsActive(e.target.checked)}
                    className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary cursor-pointer"
                  />
                  <label htmlFor="annIsActive" className="text-xs font-semibold text-muted-foreground cursor-pointer select-none">
                    Active (Render banner during set dates)
                  </label>
                </div>
              </div>

              <Button type="submit" className="w-full text-xs py-2 font-semibold cursor-pointer">
                Deploy Custom Banner Announcement
              </Button>
            </form>
          </Card>

          {/* List of custom banners */}
          <Card className="p-5 border-border/50 bg-card/60 backdrop-blur-sm shadow-none space-y-4">
            <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
              <Calendar className="h-4.5 w-4.5 text-primary" />
              Scheduled Announcements
            </h2>

            <div className="space-y-3">
              {loadingAnnouncements ? (
                <OperonLoader title="Loading banners" className="p-4" />
              ) : announcements.length === 0 ? (
                <p className="text-center py-4 text-xs text-muted-foreground italic">No custom banners created yet.</p>
              ) : (
                announcements.map((ann) => {
                  const todayStr = todayISO();
                  const isActiveToday = ann.is_active && todayStr >= ann.start_date && todayStr <= ann.end_date;
                  return (
                    <div key={ann.id} className="flex items-start justify-between gap-3 p-3 border border-border/40 rounded-xl bg-background/40 hover:bg-background/80 transition-colors">
                      <div className="flex items-start gap-2.5">
                        <span className="text-xl p-1 bg-accent/40 rounded">{ann.emoji}</span>
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="font-semibold text-xs text-foreground">{ann.title}</h3>
                            {isActiveToday && (
                              <Badge className="bg-emerald-500/10 text-emerald-600 border border-emerald-500/20 text-[9px] font-semibold px-1.5 py-0">
                                Active Today
                              </Badge>
                            )}
                            {!ann.is_active && (
                              <Badge className="bg-muted text-muted-foreground text-[9px] font-semibold px-1.5 py-0">
                                Disabled
                              </Badge>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground line-clamp-2 mt-0.5">{ann.message}</p>
                          <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground/60 mt-1">
                            <span>📅 Dates: {ann.start_date} to {ann.end_date}</span>
                            <span>•</span>
                            <span className="capitalize">Theme: {ann.theme_color}</span>
                          </div>
                        </div>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer"
                        onClick={() => handleDeleteAnnouncement(ann.id)}
                      >
                        <Trash2 className="h-4.5 w-4.5" />
                      </Button>
                    </div>
                  );
                })
              )}
            </div>
          </Card>
        </TabsContent>

        <TabsContent value="feedback" className="mt-4">
          <DemoFeedbackDashboard />
        </TabsContent>
      </Tabs>

      <AlertDialog open={!!userToToggle} onOpenChange={(open) => !open && setUserToToggle(null)}>
        <AlertDialogContent className="max-w-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {reassignOnly ? "Reassign open tasks" : userToToggle?.is_active === false ? "Reactivate user?" : "Deactivate user?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {reassignOnly ? (
                <>
                  Choose a new member for each open task of <strong>{userToToggle?.display_name}</strong>. Tasks left
                  on "Keep" stay with them. Completed tasks, worklogs, comments and history stay with them.
                </>
              ) : userToToggle?.is_active === false ? (
                <>
                  <strong>{userToToggle?.display_name}</strong> ({userToToggle?.email}) will be able to sign in again
                  and will receive emails and notifications.
                </>
              ) : (
                <>
                  <strong>{userToToggle?.display_name}</strong> ({userToToggle?.email}) will no longer be able to sign in
                  and will stop receiving emails and notifications. All their tasks, worklogs, comments and history are kept.
                  You can reactivate them at any time.
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {userToToggle && (reassignOnly || userToToggle.is_active !== false) && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-foreground">
                  Open tasks ({openTasks === null ? "loading…" : openTasks.length})
                </span>
                {chosenCount > 0 && <span className="text-muted-foreground">{chosenCount} to reassign</span>}
              </div>
              {openTasks !== null && openTasks.length === 0 && (
                <p className="text-xs text-muted-foreground">No open tasks to reassign.</p>
              )}
              {openTasks !== null && openTasks.length > 0 && (
                <>
                  <div className="flex flex-wrap gap-2">
                    <Input
                      placeholder="Filter by task, code or project…"
                      value={taskSearch}
                      onChange={(e) => setTaskSearch(e.target.value)}
                      className="h-8 min-w-40 flex-1 text-xs"
                    />
                    <Select value={taskStatus} onValueChange={setTaskStatus}>
                      <SelectTrigger className="h-8 w-36 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All statuses</SelectItem>
                        {openTaskStatuses.map((st) => (
                          <SelectItem key={st} value={st}>{st}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Select
                      value=""
                      onValueChange={(v) =>
                        setTaskAssign((prev) => {
                          const next = { ...prev };
                          shownTasks.forEach((t) => { next[t.id] = v === "__keep" ? "" : v; });
                          return next;
                        })
                      }
                    >
                      <SelectTrigger className="h-8 w-44 text-xs"><SelectValue placeholder="Set all shown to…" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__keep">Keep (clear choice)</SelectItem>
                        {reassignMembers.map((m) => (
                          <SelectItem key={m.id} value={m.id}>{m.display_name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="max-h-72 overflow-y-auto rounded-md border border-border/60 divide-y divide-border/40">
                    {shownTasks.map((t) => (
                      <div key={t.id} className="flex items-center gap-2 px-2.5 py-1.5">
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-medium text-foreground">
                            {t.task_code ? `[${t.task_code}] ` : ""}{t.task_name}
                          </div>
                          <div className="truncate text-[10px] text-muted-foreground">
                            {t.status}
                            {t.project_name ? ` · ${t.project_name}` : ""}
                            {t.due_date ? ` · due ${t.due_date.slice(0, 10)}` : ""}
                          </div>
                        </div>
                        <Select
                          value={taskAssign[t.id] || "__keep"}
                          onValueChange={(v) => setTaskAssign((prev) => ({ ...prev, [t.id]: v === "__keep" ? "" : v }))}
                        >
                          <SelectTrigger className="h-7 w-40 shrink-0 text-[11px]"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__keep">Keep</SelectItem>
                            {reassignMembers.map((m) => (
                              <SelectItem key={m.id} value={m.id}>{m.display_name}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    ))}
                    {shownTasks.length === 0 && (
                      <p className="p-3 text-xs text-muted-foreground">No tasks match the filter.</p>
                    )}
                  </div>
                </>
              )}
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={toggling}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); handleToggleActive(); }}
              disabled={toggling}
            >
              {toggling ? "Saving…" : reassignOnly ? "Reassign" : userToToggle?.is_active === false ? "Reactivate" : "Deactivate"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!userToDelete} onOpenChange={(open) => !open && setUserToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete the user account <strong>{userToDelete?.display_name}</strong> ({userToDelete?.email}). All comments and assignments will be cleaned up safely to prevent database conflicts. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                handleDelete();
              }}
              disabled={deleting}
              className="bg-destructive hover:bg-destructive/90 text-destructive-foreground"
            >
              {deleting ? "Deleting..." : "Yes, Delete User"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={inviteOpen} onOpenChange={(open) => !inviting && setInviteOpen(open)}>
        <DialogContent className="sm:max-w-md">
          <form onSubmit={handleInvite} className="space-y-4">
            <DialogHeader>
              <DialogTitle>Add user</DialogTitle>
              <DialogDescription>
                We email them a link to choose a password. The link works once and expires in 7 days.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-1.5">
              <Label htmlFor="invite-name" className="text-xs font-medium">Name</Label>
              <Input
                id="invite-name"
                required
                maxLength={100}
                autoComplete="off"
                value={inviteForm.name}
                onChange={(e) => setInviteForm({ ...inviteForm, name: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="invite-email" className="text-xs font-medium">Email</Label>
              <Input
                id="invite-email"
                type="email"
                required
                autoComplete="off"
                value={inviteForm.email}
                onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">Role</Label>
                <Select value={inviteForm.role} onValueChange={(v) => setInviteForm({ ...inviteForm, role: v as AppRole })}>
                  <SelectTrigger aria-label="Role"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="member">Member</SelectItem>
                    <SelectItem value="manager">Manager</SelectItem>
                    <SelectItem value="admin">Admin</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">Manager</Label>
                <Select
                  value={inviteForm.managerId ?? "__none"}
                  onValueChange={(v) => setInviteForm({ ...inviteForm, managerId: v === "__none" ? null : v })}
                >
                  <SelectTrigger aria-label="Manager"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none">No Manager</SelectItem>
                    {assignable(profiles).map((m) => (
                      <SelectItem key={m.id} value={m.id}>{m.display_name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={inviting} onClick={() => setInviteOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={inviting}>{inviting ? "Adding…" : "Add and send invite"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!manualLink} onOpenChange={(open) => !open && setManualLink(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Email could not be sent</DialogTitle>
            <DialogDescription>
              Send this link to <strong>{manualLink?.who}</strong> yourself. It works once and is the only way
              to set their password, so don’t post it anywhere public.
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-2">
            <Input readOnly aria-label="Password setup link" value={manualLink?.link ?? ""} onFocus={(e) => e.currentTarget.select()} className="font-mono text-xs" />
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Copy link"
              className="shrink-0"
              onClick={() =>
                navigator.clipboard.writeText(manualLink?.link ?? "").then(
                  () => toast.success("Link copied."),
                  () => toast.error("Could not copy. Select the link and copy it."),
                )
              }
            >
              <Copy className="h-4 w-4" />
            </Button>
          </div>
          <DialogFooter>
            <Button type="button" onClick={() => setManualLink(null)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!userToSignOut} onOpenChange={(open) => !open && setUserToSignOut(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Sign out on all devices?</AlertDialogTitle>
            <AlertDialogDescription>
              <strong>{userToSignOut?.display_name}</strong> will be signed out everywhere. Their password stays the same, and they can sign in again straight away. They stay signed in on a device for up to 15 minutes unless they use the app in that time.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={signingOut}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); handleSignOutEverywhere(); }} disabled={signingOut}>
              {signingOut ? "Signing out…" : "Sign out"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
