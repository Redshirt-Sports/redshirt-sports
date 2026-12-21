import { auth } from "@redshirt-sports/auth/server";
import { listNotifications } from "@redshirt-sports/db/fantasy";
import { Skeleton } from "@redshirt-sports/ui/components/skeleton";
import { cn } from "@redshirt-sports/ui/lib/utils";
import Link from "next/link";
import { connection } from "next/server";

import { ActionForm } from "@/features/fantasy/components/actions";
import { markNotificationsReadAction } from "@/features/fantasy/fantasy-notifications-actions";

const when = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "America/New_York",
});

export async function Notifications() {
  await connection();
  const { userId } = await auth.protect();
  const notices = await listNotifications({ userId });
  const unread = notices.filter((notice) => !notice.read).length;
  if (notices.length === 0) {
    return (
      <p className="text-muted-foreground flex h-18 items-center rounded-xl border border-dashed px-5">
        Nothing yet. Trade offers, waiver results and weekly scores show up
        here.
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <ActionForm
        action={markNotificationsReadAction}
        fields={{}}
        label="Mark all as read"
        pendingLabel="Saving…"
        variant="outline"
        disabled={unread === 0}
      />
      <ul className="flex flex-col divide-y rounded-xl border">
        {notices.map((notice) => (
          <li key={notice.id}>
            <Link
              href={notice.href}
              className="hover:bg-muted/50 flex items-start gap-3 px-5 py-4 transition-colors"
            >
              <span
                aria-hidden="true"
                className={cn(
                  "mt-2 size-2 shrink-0 rounded-full",
                  notice.read ? "bg-transparent" : "bg-primary",
                )}
              />
              <span className="flex min-w-0 flex-col gap-1">
                <span className={cn(!notice.read && "font-semibold")}>
                  {notice.message}
                  {notice.read ? null : (
                    <span className="sr-only"> (unread)</span>
                  )}
                </span>
                <span className="text-muted-foreground text-sm">
                  {notice.leagueName} · {when.format(notice.createdAt)}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function NotificationsSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-4">
      <Skeleton className="h-8 w-36" />
      <Skeleton className="h-18 w-full rounded-xl" />
    </div>
  );
}
