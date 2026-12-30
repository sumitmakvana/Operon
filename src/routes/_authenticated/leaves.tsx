import { OperonMark } from "@/components/brand/OperonLogo";
import { createFileRoute } from "@tanstack/react-router";
import { useState, useEffect, useMemo, useCallback } from "react";
import { useAuth } from "@/hooks/use-auth";
import { leavesService } from "@/services/leaves";
import { LeaveDialog } from "@/components/LeaveDialog";
import { MyLeaveReportDialog } from "@/components/MyLeaveReportDialog";
import { LEAVE_TYPES } from "@/components/LeaveDialog";
import { holidaysService } from "@/services/operations";
import { getHolidayDateStr } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import {
  Calendar,
  Check,
  X,
  Search,
  Plus,
  Palmtree,
  Trash2,
  RefreshCw,
  Users,
  Filter,
  Pencil,
} from "lucide-react";

import type { Leave } from "@/lib/types";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/leaves")({
  component: TeamMemberLeavesPage,
});

export function TeamMemberLeavesPage() {
  const { user, isManager } = useAuth();
  const [leaves, setLeaves] = useState<Leave[]>([]);

  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("__all");
  const [typeFilter, setTypeFilter] = useState<string>("__all");
  const [memberFilter, setMemberFilter] = useState<string>("__all");
  const [monthFilter, setMonthFilter] = useState<string>("__all"); // "YYYY-MM"
  const [pageSize, setPageSize] = useState<number>(10);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [leaveDialogOpen, setLeaveDialogOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [editingLeave, setEditingLeave] = useState<Leave | null>(null);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  // Office holidays from today onwards, for the summary strip
  const [upcomingHolidays, setUpcomingHolidays] = useState<number | null>(null);
  useEffect(() => {
    const today = new Date().toISOString().split("T")[0];
    holidaysService
      .list()
      .then((rows) => setUpcomingHolidays(rows.filter((h) => getHolidayDateStr(h) >= today).length))
      .catch(() => setUpcomingHolidays(null));
  }, []);

  const loadLeaves = useCallback(async () => {
    setLoading(true);
    try {
      const data = await leavesService.getLeaves();
      setLeaves(data);
    } catch (err) {
      toast.error("Failed to load leaves: " + (err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLeaves();
  }, [loadLeaves]);

  // Actions
  const handleApprove = async (id: string) => {
    setActionLoadingId(id);
    try {
      await leavesService.updateStatus(id, "approved");
      toast.success("Leave request approved!");
      await loadLeaves();
    } catch (err) {
      toast.error("Failed to approve leave: " + (err as Error).message);
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleReject = async (id: string) => {
    setActionLoadingId(id);
    try {
      await leavesService.updateStatus(id, "rejected");
      toast.success("Leave request rejected.");
      await loadLeaves();
    } catch (err) {
      toast.error("Failed to reject leave: " + (err as Error).message);
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleCancel = async (id: string) => {
    if (!confirm("Are you sure you want to cancel this leave record?")) return;
    setActionLoadingId(id);
    try {
      await leavesService.deleteLeave(id, "Cancelled by manager/admin");
      toast.success("Leave record cancelled.");
      await loadLeaves();
    } catch (err) {
      toast.error("Failed to cancel leave: " + (err as Error).message);
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleDeletePermanently = async (id: string) => {
    if (!confirm("Are you sure you want to permanently delete this leave row? This cannot be undone.")) return;
    setActionLoadingId(id);
    try {
      await leavesService.deleteLeave(id, "Permanently deleted", true);
      toast.success("Leave record permanently deleted.");
      await loadLeaves();
    } catch (err) {
      toast.error("Failed to delete leave: " + (err as Error).message);
    } finally {
      setActionLoadingId(null);
    }
  };


  // Format date helper (e.g. 31-Aug-24)
  const formatDate = (dateStr?: string) => {
    if (!dateStr) return "—";
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      const day = d.getDate().toString().padStart(2, "0");
      const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      const month = monthNames[d.getMonth()];
      const year = d.getFullYear().toString().slice(-2);
      return `${day}-${month}-${year}`;
    } catch {
      return dateStr;
    }
  };

  // Metrics
  const metrics = useMemo(() => {
    const todayStr = new Date().toISOString().split("T")[0];
    const pending = leaves.filter((l) => l.status === "pending").length;
    const onLeaveToday = leaves.filter(
      (l) => l.status === "approved" && l.leave_type !== "wfh" && todayStr >= l.start_date && todayStr <= l.end_date
    ).length;
    const wfhToday = leaves.filter(
      (l) => l.status === "approved" && l.leave_type === "wfh" && todayStr >= l.start_date && todayStr <= l.end_date
    ).length;
    const approvedThisMonth = leaves.filter(
      (l) => l.status === "approved" && (l.start_date || "").slice(0, 7) === todayStr.slice(0, 7)
    ).length;
    return { pending, onLeaveToday, wfhToday, approvedThisMonth };
  }, [leaves]);

  // Filter options come from the loaded leave records
  const memberOptions = useMemo(() => {
    const map = new Map<string, string>();
    leaves.forEach((l) => map.set(l.user_id, l.user_name || "Team Member"));
    return Array.from(map, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [leaves]);

  const monthOptions = useMemo(() => {
    const months = new Set<string>();
    leaves.forEach((l) => l.start_date && months.add(l.start_date.slice(0, 7)));
    return Array.from(months)
      .sort()
      .reverse()
      .map((ym) => {
        const [y, m] = ym.split("-").map(Number);
        return { id: ym, label: new Date(y, m - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" }) };
      });
  }, [leaves]);

  // Filtered leaves
  const filteredLeaves = useMemo(() => {
    return leaves.filter((l) => {
      if (statusFilter !== "__all" && l.status !== statusFilter) return false;
      if (typeFilter !== "__all" && l.leave_type !== typeFilter) return false;
      if (memberFilter !== "__all" && l.user_id !== memberFilter) return false;
      if (monthFilter !== "__all" && (l.start_date || "").slice(0, 7) !== monthFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const nameMatch = (l.user_name || "").toLowerCase().includes(q);
        const reasonMatch = (l.reason || "").toLowerCase().includes(q);
        const reqMatch = (l.request_to_name || "").toLowerCase().includes(q);
        const typeMatch = (l.leave_type || "").toLowerCase().includes(q);
        if (!nameMatch && !reasonMatch && !reqMatch && !typeMatch) return false;
      }
      return true;
    });
  }, [leaves, statusFilter, typeFilter, memberFilter, monthFilter, search]);

  // Per-type summary of the records currently shown (follows the same filters as the table)
  const typeSummary = useMemo(
    () =>
      LEAVE_TYPES.map((t) => {
        const rows = filteredLeaves.filter((l) => (l.leave_type === "casual" ? "planned" : l.leave_type) === t.id);
        return { ...t, records: rows.length, days: rows.reduce((a, l) => a + Number(l.days_count ?? 1), 0) };
      }),
    [filteredLeaves]
  );

  // Pagination
  const paginatedLeaves = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredLeaves.slice(start, start + pageSize);
  }, [filteredLeaves, currentPage, pageSize]);

  const totalPages = Math.ceil(filteredLeaves.length / pageSize) || 1;

  return (
    <div className="p-3 sm:p-6 max-w-7xl mx-auto space-y-4">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <h1 className="sr-only">Leave & WFH Management</h1>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setReportOpen(true)}
            className="h-8 text-xs gap-1 border-border"
          >
            <Calendar className="h-3.5 w-3.5" />
            My Leave Report
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={loadLeaves}
            disabled={loading}
            className="h-8 text-xs gap-1 border-border"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
            Refresh
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setEditingLeave(null);
              setLeaveDialogOpen(true);
            }}
            className="h-8 text-xs gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer"
          >
            <Plus className="h-4 w-4" /> Apply Leave / WFH
          </Button>

        </div>
      </div>

      {/* Summary strip */}
      <div className="stat-strip grid grid-cols-2 lg:grid-cols-4">
        {[
          { label: "On Leave Today", value: metrics.onLeaveToday, note: metrics.wfhToday ? `${metrics.wfhToday} working from home` : "" },
          { label: "Pending Requests", value: metrics.pending, note: "" },
          { label: "Approved This Month", value: metrics.approvedThisMonth, note: "" },
          { label: "Upcoming Holidays", value: upcomingHolidays ?? "—", note: "" },
        ].map((m) => (
          <div key={m.label} className="bg-card px-4 py-3">
            <div className="text-xs text-muted-foreground">{m.label}</div>
            <div className="mt-1 text-[22px] font-medium tabular-nums leading-tight text-foreground">{m.value}</div>
            {m.note && <div className="text-xs text-muted-foreground">{m.note}</div>}
          </div>
        ))}
      </div>

      {/* Records and days by type (follows the filters below) */}
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {typeSummary.map((t) => (
          <span key={t.id} className="whitespace-nowrap">
            {t.label}{" "}
            <span className="tabular-nums text-foreground">{t.records}</span>
            {" · "}
            <span className="tabular-nums">{Number.isInteger(t.days) ? t.days : t.days.toFixed(1)}d</span>
          </span>
        ))}
      </div>

      {/* Main Table Card */}
      <div className="overflow-hidden rounded-lg border border-border bg-card">
        {/* Table Top Controls Bar (entries, status tabs, type filter & search) */}
        <div className="p-3 border-b border-border flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span>Show</span>
              <Select value={pageSize.toString()} onValueChange={(val) => { setPageSize(Number(val)); setCurrentPage(1); }}>
                <SelectTrigger className="h-8 w-16 text-xs bg-background border-border">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-popover border-border">
                  <SelectItem value="5" className="text-xs">5</SelectItem>
                  <SelectItem value="10" className="text-xs">10</SelectItem>
                  <SelectItem value="25" className="text-xs">25</SelectItem>
                  <SelectItem value="50" className="text-xs">50</SelectItem>
                </SelectContent>
              </Select>
              <span>entries</span>
            </div>

            {/* Quick Status Tabs */}
            <div className="flex max-w-full items-center gap-0.5 overflow-x-auto rounded-lg border border-border bg-background/60 p-0.5 no-scrollbar">
              {[
                { id: "__all", label: "All" },
                { id: "pending", label: "Pending" },
                { id: "approved", label: "Approved" },
                { id: "tentative", label: "Tentative" },
                { id: "rejected", label: "Rejected" },
                { id: "cancelled", label: "Cancelled" },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => { setStatusFilter(tab.id); setCurrentPage(1); }}
                  className={cn(
                    "shrink-0 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer",
                    statusFilter === tab.id
                      ? "bg-accent text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {tab.label}
                  {tab.id === "pending" && metrics.pending > 0 && (
                    <span className="ml-1.5 px-1.5 py-0.2 rounded-full bg-status-hold/30 text-status-hold text-[10px] font-semibold">
                      {metrics.pending}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Select value={memberFilter} onValueChange={(val) => { setMemberFilter(val); setCurrentPage(1); }}>
              <SelectTrigger className="h-8 w-full sm:w-44 text-xs bg-background border-border" aria-label="Filter by member">
                <Users className="mr-1.5 h-3.5 w-3.5 text-muted-foreground" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="bg-popover border-border max-h-60">
                <SelectItem value="__all" className="text-xs">All members</SelectItem>
                {memberOptions.map((m) => (
                  <SelectItem key={m.id} value={m.id} className="text-xs">{m.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={monthFilter} onValueChange={(val) => { setMonthFilter(val); setCurrentPage(1); }}>
              <SelectTrigger className="h-8 w-full sm:w-44 text-xs bg-background border-border" aria-label="Filter by month">
                <Calendar className="mr-1.5 h-3.5 w-3.5 text-muted-foreground" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="bg-popover border-border max-h-60">
                <SelectItem value="__all" className="text-xs">All months</SelectItem>
                {monthOptions.map((m) => (
                  <SelectItem key={m.id} value={m.id} className="text-xs">{m.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* Search Input */}
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                type="text"
                placeholder="Type here to search..."
                value={search}
                onChange={(e) => { setSearch(e.target.value); setCurrentPage(1); }}
                className="h-8 pl-8 text-xs bg-background border-border"
              />
            </div>
          </div>
        </div>

        {/* The Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-border text-xs text-muted-foreground">
                <th className="px-4 py-2.5 font-medium">Member</th>
                <th className="px-4 py-2.5 font-medium">Type</th>
                <th className="px-4 py-2.5 font-medium">From</th>
                <th className="px-4 py-2.5 font-medium">To</th>
                <th className="px-4 py-2.5 font-medium">Days</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 font-medium">Action</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-border">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-muted-foreground">
                    <OperonMark motion="loop" className="mx-auto mb-2 h-8 w-8 text-foreground" />
                    Loading leave records...
                  </td>
                </tr>
              ) : paginatedLeaves.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-muted-foreground">
                    <Palmtree className="h-7 w-7 mx-auto mb-2 text-muted-foreground/50" />
                    No leave or WFH records found.
                  </td>
                </tr>
              ) : (
                paginatedLeaves.map((l, index) => {
                  const isWfh = l.leave_type === "wfh";
                  const isHalfDay = l.leave_type === "half_day" || l.days_count === 0.5;
                  const initials = (l.user_name || "TM")
                    .split(" ")
                    .map((n) => n[0])
                    .join("")
                    .slice(0, 2)
                    .toUpperCase();

                  return (
                    <tr
                      key={l.id}
                      className="hover:bg-muted/30 transition-colors"
                    >
                      <td
                        className="px-4 py-2.5"
                        title={`Applied ${formatDate(l.created_at)} · Request to ${l.request_to_name || "Manager / Admin"}`}
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-accent text-[10px] font-semibold text-muted-foreground">{initials}</span>
                          <span className="whitespace-nowrap text-[13px] text-foreground">{l.user_name || "Team Member"}</span>
                        </div>
                      </td>
                      <td className="max-w-xs px-4 py-2.5">
                        <div className="whitespace-nowrap text-[13px] capitalize text-foreground">
                          {isWfh ? "WFH" : l.leave_type.replace("_", " ")}
                          {isHalfDay && l.leave_type !== "half_day" ? " (half day)" : ""}
                        </div>
                        {l.reason && <div className="truncate text-muted-foreground" title={l.reason}>{l.reason}</div>}
                        {l.handover_note && <div className="truncate text-muted-foreground" title={l.handover_note}>Handover: {l.handover_note}</div>}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-[13px] tabular-nums text-foreground">{formatDate(l.start_date)}</td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-[13px] tabular-nums text-foreground">{formatDate(l.end_date)}</td>
                      <td className="px-4 py-2.5 text-[13px] tabular-nums text-foreground">{l.days_count ?? 1}</td>
                      <td className="whitespace-nowrap px-4 py-2.5">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-border px-2 py-0.5 capitalize text-muted-foreground">
                          <span
                            className={cn(
                              "h-1.5 w-1.5 rounded-full",
                              l.status === "approved"
                                ? "bg-muted-foreground"
                                : l.status === "rejected"
                                  ? "bg-rose-400"
                                  : "border border-muted-foreground",
                            )}
                          />
                          {l.status}
                        </span>
                      </td>

                      {/* Actions Column */}
                      <td className="whitespace-nowrap px-4 py-2.5">
                        <div className="inline-flex items-center gap-1.5 flex-nowrap">
                          {/* Edit Button for the creator or manager/admin */}
                          {(l.user_id === user?.id || isManager) && (
                            <Button
                              size="sm"
                              variant="outline"
                              title="Edit Leave / WFH Request"
                              onClick={() => {
                                setEditingLeave(l);
                                setLeaveDialogOpen(true);
                              }}
                              className="h-7 px-2 text-[11px] font-medium text-foreground bg-background hover:bg-muted/80 border-border rounded-md cursor-pointer gap-1 transition-colors shadow-none"
                            >
                              <Pencil className="h-3 w-3 text-muted-foreground" /> Edit
                            </Button>
                          )}

                          {l.status === "pending" ? (
                            <>
                              <Button
                                size="sm"
                                onClick={() => handleApprove(l.id)}
                                disabled={actionLoadingId === l.id}
                                variant="outline"
                                className="h-7 px-2.5 text-xs border-input bg-transparent text-foreground hover:bg-accent rounded-full cursor-pointer gap-1"
                              >
                                <Check className="h-3.5 w-3.5" /> Approve
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleReject(l.id)}
                                disabled={actionLoadingId === l.id}
                                className="h-7 px-2.5 text-xs border-input bg-transparent text-foreground hover:bg-accent rounded-full cursor-pointer gap-1"
                              >
                                <X className="h-3.5 w-3.5" /> Reject
                              </Button>
                            </>
                          ) : l.status === "approved" || l.status === "tentative" ? (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleCancel(l.id)}
                              disabled={actionLoadingId === l.id}
                              className="h-7 px-2.5 text-[11px] font-medium text-muted-foreground hover:text-amber-400 hover:bg-amber-400/10 border-border hover:border-amber-400/30 rounded-md cursor-pointer transition-colors shadow-none"
                            >
                              Cancel
                            </Button>
                          ) : (
                            /* Rejected or Cancelled */
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleApprove(l.id)}
                              disabled={actionLoadingId === l.id}
                              className="h-7 px-2 text-[11px] font-medium text-muted-foreground hover:bg-accent border-input rounded-full cursor-pointer gap-1 shadow-none"
                            >
                              <Check className="h-3 w-3" /> Re-approve
                            </Button>
                          )}

                          {/* Permanent Delete Row Button */}
                          {(l.user_id === user?.id || isManager) && (
                            <Button
                              size="sm"
                              variant="ghost"
                              title="Permanently delete this leave record"
                              onClick={() => handleDeletePermanently(l.id)}
                              disabled={actionLoadingId === l.id}
                              className="h-7 w-7 p-0 flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/15 rounded-md cursor-pointer transition-colors shrink-0"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      </td>



                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="p-3 border-t border-border flex items-center justify-between text-xs text-muted-foreground bg-muted/10">
          <div>
            Showing {filteredLeaves.length > 0 ? (currentPage - 1) * pageSize + 1 : 0} to{" "}
            {Math.min(currentPage * pageSize, filteredLeaves.length)} of {filteredLeaves.length} entries
          </div>

          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage === 1}
              className="h-7 px-2 text-xs border-border"
            >
              Previous
            </Button>
            <span className="px-2 font-medium text-foreground">
              {currentPage} / {totalPages}
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage === totalPages}
              className="h-7 px-2 text-xs border-border"
            >
              Next
            </Button>
          </div>
        </div>
      </div>

      <MyLeaveReportDialog open={reportOpen} onOpenChange={setReportOpen} />

      {/* Leave Application Modal */}
      <LeaveDialog
        open={leaveDialogOpen}
        onOpenChange={(open) => {
          setLeaveDialogOpen(open);
          if (!open) setEditingLeave(null);
        }}
        leaveToEdit={editingLeave}
        onSuccess={loadLeaves}
      />
    </div>
  );
}

