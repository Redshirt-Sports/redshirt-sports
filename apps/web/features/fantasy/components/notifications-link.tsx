import { auth } from "@redshirt-sports/auth/server";
import { countUnreadNotifications } from "@redshirt-sports/db/fantasy";
import { Skeleton } from "@redshirt-sports/ui/components/skeleton";
import Link from "next/link";
import { connection } from "next/server";

/** The link to /fantasy/notifications, with how many are unread. */
export async function NotificationsLink() {
  await connection();
  const { userId } = await auth.protect();
  const unread = await countUnreadNotifications(userId);
  return (
    <Link
      href="/fantasy/notifications"
      className="inline-flex h-9 items-center gap-2 rounded-md border px-3 text-sm font-medium hover:bg-muted"
    >
      Notifications
      {unread > 0 ? (
        <span className="bg-primary text-primary-foreground rounded-full px-2 text-xs tabular-nums">
          {unread}
          <span className="sr-only"> unread</span>
        </span>
      ) : null}
    </Link>
  );
}

/** The same box as the link, so nothing moves when the count arrives. */
export function NotificationsLinkSkeleton() {
  return <Skeleton aria-busy="true" className="h-9 w-32 rounded-md" />;
}
