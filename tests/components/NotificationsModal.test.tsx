import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { AppNotification } from "@/lib/types";
import { notificationSeverity, splitByPriority } from "@/lib/notification-priority";

const mk = (id: string, type: string, minutesAgo: number, read = false): AppNotification => ({
  id,
  user_id: "me",
  type,
  title: id,
  body: null,
  task_id: "t1",
  read_at: read ? new Date().toISOString() : null,
  created_at: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
});

const items = [
  mk("digest", "eod_digest", 1),
  mk("assigned", "task_assigned", 2),
  mk("review", "review_requested", 3),
  mk("blocked", "task_blocked", 30),
  mk("seen-blocked", "task_blocked", 5, true),
];
const markRead = vi.fn();

vi.mock("@/hooks/use-notifications", () => ({
  useNotifications: () => ({
    items,
    markRead,
    markAllRead: vi.fn(),
    unreadCount: 4,
    hasMore: false,
    loadMore: vi.fn(),
    ensureLoaded: vi.fn(async () => {}),
  }),
}));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));

import { NotificationsModalContent } from "@/components/NotificationsModal";

describe("notification priority", () => {
  it("takes the severity from the type; unlisted types are muted", () => {
    expect(notificationSeverity("task_blocked")).toBe("urgent");
    expect(notificationSeverity("review_requested")).toBe("attention");
    expect(notificationSeverity("task_assigned")).toBe("info");
    expect(notificationSeverity("eod_digest")).toBe("muted");
  });

  it("pins unread urgent then attention; the rest is newest first and nothing is lost", () => {
    const { pinned, rest } = splitByPriority(items);
    expect(pinned.map((n) => n.id)).toEqual(["blocked", "review"]);
    expect(rest.map((n) => n.id)).toEqual(["digest", "assigned", "seen-blocked"]);
  });
});

describe("NotificationsModalContent", () => {
  it("shows the Important group first, with a severity on every row", () => {
    render(<NotificationsModalContent />);
    const headings = screen.getAllByRole("heading", { level: 3 });
    expect(headings[0].textContent).toBe("Important");
    const pinned = within(headings[0].parentElement!).getAllByRole("button");
    expect(pinned.map((r) => r.getAttribute("data-severity"))).toEqual(["urgent", "attention"]);
    expect(document.querySelectorAll("[data-severity]")).toHaveLength(items.length);
  });

  it("opens a row with the keyboard and marks it read", () => {
    render(<NotificationsModalContent />);
    fireEvent.keyDown(screen.getByText("review").closest('[role="button"]')!, { key: "Enter" });
    expect(markRead).toHaveBeenCalledWith("review");
  });
});
