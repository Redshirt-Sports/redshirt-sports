import { buttonVariants } from "@redshirt-sports/ui/components/button";
import type { Metadata } from "next";
import Link from "next/link";

import { noIndexRobots } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Page Not Found",
  description: "The page you are looking for does not exist.",
  robots: noIndexRobots,
};

export default function NotFound() {
  return (
    // A screen tall, like the article shell a missing slug streams from, so
    // the footer stays put when this replaces it.
    <div className="flex min-h-dvh flex-col items-center justify-center p-4">
      {/* A fixed width and left edge, so the text stays put when the web font
          replaces the fallback; centered text would move. */}
      <div className="flex w-64 flex-col items-start gap-4">
        <h1 className="text-foreground text-6xl motion-safe:animate-bounce font-bold">
          404
        </h1>
        <p className="text-muted-foreground animate-fade-in text-lg">
          This page doesn't exist.
        </p>
        <Link href="/" className={buttonVariants()}>
          Return Home
        </Link>
      </div>
    </div>
  );
}
