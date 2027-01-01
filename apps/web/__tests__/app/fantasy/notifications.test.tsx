import type { ReactNode } from "react";

const mocks = vi.hoisted(() => ({
  connection: vi.fn(),
  protect: vi.fn(),
  refresh: vi.fn(),
  capture: vi.fn(),
  listNotifications: vi.fn(),
  countUnreadNotifications: vi.fn(),
  markNotificationsRead: vi.fn(),
}));

vi.mock("next/server", () => ({ connection: mocks.connection }));
vi.mock("next/cache", () => ({ refresh: mocks.refresh }));
vi.mock("next/link", () => ({
  default: ({
    children,
    href,
    ...props
  }: {
    children: ReactNode;
    href: string;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("@redshirt-sports/auth/server", () => ({
  auth: { protect: mocks.protect },
  currentUser: vi.fn(),
}));
vi.mock("@redshirt-sports/db/queries", () => ({
  createUser: vi.fn(),
  getUserDisplayFields: vi.fn(),
}));
vi.mock("@redshirt-sports/db/fantasy", () => ({
  FantasyError: class extends Error {},
  listNotifications: mocks.listNotifications,
  countUnreadNotifications: mocks.countUnreadNotifications,
  markNotificationsRead: mocks.markNotificationsRead,
  listLeaguesForUser: vi.fn(),
}));
vi.mock("@sentry/nextjs", () => ({ captureException: mocks.capture }));
vi.mock("@/features/fantasy/components/actions", () => ({
  ActionForm: ({ label, disabled }: { label: string; disabled?: boolean }) => (
    <button type="submit" disabled={disabled}>
      {label}
    </button>
  ),
}));
vi.mock("@/features/fantasy/components/forms", () => ({
  CreateLeagueForm: () => null,
  JoinLeagueForm: () => null,
}));

import { render, screen } from "@testing-library/react";

import NotificationsPage from "@/app/fantasy/notifications/page";
import {
  Notifications,
  NotificationsSkeleton,
} from "@/features/fantasy/components/notifications";
import {
  NotificationsLink,
  NotificationsLinkSkeleton,
} from "@/features/fantasy/components/notifications-link";
import { IDLE } from "@/features/fantasy/fantasy-format";
import { markNotificationsReadAction } from "@/features/fantasy/fantasy-notifications-actions";

const notice = (overrides: Record<string, unknown> = {}) => ({
  id: "n1",
  leagueId: "l1",
  leagueName: "Big Sky Bash",
  kind: "week_result",
  message: "Week 3: you beat Bison, 101.5–99.0.",
  href: "/fantasy/leagues/l1/matchup?week=3",
  createdAt: new Date("2026-09-23T14:05:00Z"),
  read: false,
  ...overrides,
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.protect.mockResolvedValue({ userId: "user_1" });
});

describe("notifications page", () => {
  it("streams notices behind a placeholder", () => {
    expect(NotificationsPage().type).toBe("div");
    const { container } = render(<NotificationsSkeleton />);
    expect(container.firstElementChild).toHaveAttribute("aria-busy", "true");
  });

  it("says what will show up when there's nothing yet", async () => {
    mocks.listNotifications.mockResolvedValueOnce([]);
    render(await Notifications());
    expect(mocks.connection).toHaveBeenCalled();
    expect(mocks.listNotifications).toHaveBeenCalledWith({ userId: "user_1" });
    expect(screen.getByText(/Nothing yet/)).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("links each notice and marks the unread ones", async () => {
    mocks.listNotifications.mockResolvedValueOnce([
      notice(),
      notice({
        id: "n2",
        kind: "trade_offer",
        message: "Hawks sent you a trade offer.",
        href: "/fantasy/leagues/l1/activity",
        read: true,
      }),
    ]);
    render(await Notifications());
    const [first, second] = screen.getAllByRole("link");
    expect(first).toHaveAttribute("href", "/fantasy/leagues/l1/matchup?week=3");
    expect(first).toHaveTextContent(
      "Week 3: you beat Bison, 101.5–99.0. (unread)",
    );
    expect(first).toHaveTextContent("Big Sky Bash · Sep 23, 10:05 AM");
    expect(second).not.toHaveTextContent("(unread)");
    expect(
      screen.getByRole("button", { name: "Mark all as read" }),
    ).toBeEnabled();
  });

  it("disables mark-all when everything is read", async () => {
    mocks.listNotifications.mockResolvedValueOnce([notice({ read: true })]);
    render(await Notifications());
    expect(
      screen.getByRole("button", { name: "Mark all as read" }),
    ).toBeDisabled();
  });
});

describe("notifications link", () => {
  it("holds its place while the count loads", () => {
    const { container } = render(<NotificationsLinkSkeleton />);
    expect(container.firstElementChild).toHaveAttribute("aria-busy", "true");
  });

  it("shows the unread count, or none", async () => {
    mocks.countUnreadNotifications.mockResolvedValueOnce(3);
    const { unmount } = render(await NotificationsLink());
    expect(screen.getByRole("link")).toHaveAttribute(
      "href",
      "/fantasy/notifications",
    );
    expect(screen.getByRole("link")).toHaveTextContent("Notifications3 unread");
    unmount();
    mocks.countUnreadNotifications.mockResolvedValueOnce(0);
    render(await NotificationsLink());
    expect(screen.getByRole("link")).toHaveTextContent(/^Notifications$/);
  });
});

describe("markNotificationsReadAction", () => {
  it("marks everything read and refreshes", async () => {
    expect(await markNotificationsReadAction(IDLE, new FormData())).toEqual({
      status: "saved",
      message: "All caught up.",
    });
    expect(mocks.markNotificationsRead).toHaveBeenCalledWith({
      userId: "user_1",
      now: expect.any(Date),
    });
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it("hides a failure behind a generic message", async () => {
    mocks.markNotificationsRead.mockRejectedValueOnce(new Error("db down"));
    expect(await markNotificationsReadAction(IDLE, new FormData())).toEqual({
      status: "error",
      message: "Something went wrong. Try again in a minute.",
    });
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
});
