import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import {
  Notifications,
  NotificationsSkeleton,
} from "@/features/fantasy/components/notifications";
import { noIndexRobots } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Notifications",
  robots: noIndexRobots,
};

export default function NotificationsPage() {
  return (
    <div className="container flex flex-col gap-8 pt-12 pb-16">
      <header className="flex flex-col gap-4">
        <Link
          href="/fantasy"
          className="text-muted-foreground text-sm hover:underline"
        >
          ← Your leagues
        </Link>
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl md:text-5xl">
          Notifications
        </h1>
      </header>
      <Suspense fallback={<NotificationsSkeleton />}>
        <Notifications />
      </Suspense>
    </div>
  );
}
